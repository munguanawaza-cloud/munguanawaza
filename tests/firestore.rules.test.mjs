import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, Timestamp, where, deleteDoc } from 'firebase/firestore';

const PROJECT_ID = 'demo-mungu-anaweza';
const DATABASE_ID = 'ai-studio-munguanaweza-905bb4ff-52f9-4c65-b5cf-dbafdb709862';
let env;

const ad = (userId, status = 'draft') => ({
  userId, title: 'Used delivery motorcycle', description: 'A well maintained motorcycle for local deliveries.',
  price: 900, currency: 'USD', categoryId: 'vehicles',
  location: { city: 'Kolwezi', area: 'Centre' }, images: [],
  status, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), views: 0, inquiries: 0
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8'),
      databaseId: DATABASE_ID
    }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'categories', 'vehicles'), {
      name: 'Vehicles', icon: 'car', active: true, sortOrder: 1
    });
    await setDoc(doc(db, 'categories', 'archived'), {
      name: 'Archived', icon: 'archive', active: false, sortOrder: 99
    });
    await setDoc(doc(db, 'ads', 'published-ad'), {
      ...ad('seller1', 'published'),
      createdAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
      updatedAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
      expiresAt: Timestamp.fromDate(new Date('2030-01-01T00:00:00Z'))
    });
    await setDoc(doc(db, 'ads', 'expired-ad'), {
      ...ad('seller1', 'published'),
      createdAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
      updatedAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
      expiresAt: Timestamp.fromDate(new Date('2026-01-02T00:00:00Z'))
    });
    await setDoc(doc(db, 'ads', 'seller-private'), {
      ...ad('seller1', 'pending'),
      createdAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
      updatedAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'))
    });
  });
});

after(async () => { await env?.cleanup(); });

test('public category query returns only active categories and admins cannot hard-delete them', async () => {
  const publicDb = env.unauthenticatedContext().firestore();
  const activeCategories = query(
    collection(publicDb, 'categories'),
    where('active', '==', true)
  );
  const snapshot = await assertSucceeds(getDocs(activeCategories));
  assert.equal(snapshot.size, 1);
  assert.equal(snapshot.docs[0].id, 'vehicles');

  const adminDb = env.authenticatedContext('moderator1', {
    email_verified: true,
    admin: true
  }).firestore();
  await assertFails(deleteDoc(doc(adminDb, 'categories', 'vehicles')));
});

test('anonymous users can read published, unexpired ads', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'ads', 'published-ad')));
});

test('public market query can list only published, unexpired ads', async () => {
  const db = env.unauthenticatedContext().firestore();
  const publicAds = query(
    collection(db, 'ads'),
    where('status', '==', 'published'),
    where('expiresAt', '>', Timestamp.fromMillis(Date.now() + 60_000)),
    where('location.city', '==', 'Kolwezi'),
    limit(60)
  );
  const snapshot = await assertSucceeds(getDocs(publicAds));
  assert.equal(snapshot.size, 1);
  assert.equal(snapshot.docs[0].id, 'published-ad');
});

test('public listing without an expiry constraint is denied', async () => {
  const db = env.unauthenticatedContext().firestore();
  const unsafeQuery = query(
    collection(db, 'ads'),
    where('status', '==', 'published')
  );
  await assertFails(getDocs(unsafeQuery));
});

test('anonymous users cannot read expired or pending ads', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'ads', 'expired-ad')));
  await assertFails(getDoc(doc(db, 'ads', 'seller-private')));
});

test('verified owner can read their pending ad but another user cannot', async () => {
  const owner = env.authenticatedContext('seller1', { email_verified: true }).firestore();
  const other = env.authenticatedContext('seller2', { email_verified: true }).firestore();
  await assertSucceeds(getDoc(doc(owner, 'ads', 'seller-private')));
  await assertFails(getDoc(doc(other, 'ads', 'seller-private')));
});

test('verified user can create own draft using server timestamps', async () => {
  const db = env.authenticatedContext('seller2', { email_verified: true }).firestore();
  await assertSucceeds(setDoc(doc(db, 'ads', 'new-draft'), ad('seller2')));
});

test('user cannot create an ad for another owner or publish directly', async () => {
  const db = env.authenticatedContext('seller2', { email_verified: true }).firestore();
  await assertFails(setDoc(doc(db, 'ads', 'spoofed-owner'), ad('seller1')));
  await assertFails(setDoc(doc(db, 'ads', 'self-published'), {
    ...ad('seller2', 'published'), expiresAt: Timestamp.fromDate(new Date('2030-01-01T00:00:00Z'))
  }));
});

test('owner cannot change moderation state or counters', async () => {
  const db = env.authenticatedContext('seller1', { email_verified: true }).firestore();
  await assertFails(updateDoc(doc(db, 'ads', 'seller-private'), {
    status: 'published', expiresAt: Timestamp.fromDate(new Date('2030-01-01T00:00:00Z')),
    updatedAt: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db, 'ads', 'seller-private'), {
    views: 1, updatedAt: serverTimestamp()
  }));
});

test('non-admin cannot create or verify payment ledger entries', async () => {
  const db = env.authenticatedContext('seller1', { email_verified: true }).firestore();
  await assertFails(setDoc(doc(db, 'ad_payments', 'payment1'), {
    adId: 'seller-private', userId: 'seller1', amount: 20, currency: 'USD',
    status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  }));
});

test('verified admin custom claim can moderate pending ads', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'ads', 'moderation-target'), {
      ...ad('seller1', 'pending'),
      createdAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
      updatedAt: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'))
    });
  });
  const admin = env.authenticatedContext('moderator1', { email_verified: true, admin: true }).firestore();
  await assertSucceeds(updateDoc(doc(admin, 'ads', 'moderation-target'), {
    status: 'published',
    expiresAt: Timestamp.fromDate(new Date('2030-01-01T00:00:00Z')),
    reviewedAt: serverTimestamp(),
    reviewedBy: 'moderator1',
    updatedAt: serverTimestamp()
  }));
});
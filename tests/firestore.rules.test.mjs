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

test('existing connection health document is get-only and cannot be listed or written', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'test', 'connection')));
  await assertFails(getDocs(collection(db, 'test')));
  await assertFails(setDoc(doc(db, 'test', 'connection'), { ok: true }));
});

test('verified operator can create only a valid pending order owned by their uid', async () => {
  const db = env.authenticatedContext('driver1', { email_verified: true }).firestore();
  const validOrder = {
    creatorUid: 'driver1', creatorName: 'Driver One', customer: 'Customer One',
    details: 'Collect package from merchant', status: 'pending',
    acceptedByUid: '', acceptedByName: '',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(db, 'orders', 'order-valid'), validOrder));
  await assertFails(setDoc(doc(db, 'orders', 'order-spoofed'), {
    ...validOrder, creatorUid: 'driver2'
  }));
  await assertFails(setDoc(doc(db, 'orders', 'order-forged'), {
    ...validOrder, status: 'completed'
  }));
});

test('verified chat users cannot spoof sender identity or claim admin role', async () => {
  const db = env.authenticatedContext('employee1', { email_verified: true }).firestore();
  const message = {
    channel: 'kolwezi-dispatch', senderUid: 'employee1', senderName: 'Employee One',
    senderRole: 'Employé', message: 'Pickup ready', createdAt: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(db, 'kolwezi_chat', 'message-valid'), message));
  await assertFails(setDoc(doc(db, 'kolwezi_chat', 'message-spoofed'), {
    ...message, senderUid: 'employee2'
  }));
  await assertFails(setDoc(doc(db, 'kolwezi_chat', 'message-fake-admin'), {
    ...message, senderRole: 'Admin'
  }));
});

test('non-admin cannot skip pending order to completed or change immutable creator fields', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'orders', 'order-transition'), {
      creatorUid: 'creator1', creatorName: 'Creator One', customer: 'Customer One',
      details: 'Deliver package', status: 'pending', acceptedByUid: '', acceptedByName: '',
      createdAt: Timestamp.fromDate(new Date('2026-12-01T00:00:00Z')),
      updatedAt: Timestamp.fromDate(new Date('2026-12-01T00:00:00Z'))
    });
  });
  const db = env.authenticatedContext('driver1', { email_verified: true }).firestore();
  await assertFails(updateDoc(doc(db, 'orders', 'order-transition'), {
    status: 'completed', updatedAt: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db, 'orders', 'order-transition'), {
    creatorUid: 'driver1', updatedAt: serverTimestamp()
  }));
});

test('verified operator can accept a pending order and its creator can complete it', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'orders', 'order-lifecycle'), {
      creatorUid: 'creator1', creatorName: 'Creator One', customer: 'Customer One',
      details: 'Deliver package', status: 'pending', acceptedByUid: '', acceptedByName: '',
      createdAt: Timestamp.fromDate(new Date('2026-12-01T00:00:00Z')),
      updatedAt: Timestamp.fromDate(new Date('2026-12-01T00:00:00Z'))
    });
  });
  const operator = env.authenticatedContext('driver1', { email_verified: true }).firestore();
  await assertSucceeds(updateDoc(doc(operator, 'orders', 'order-lifecycle'), {
    status: 'accepted', acceptedByUid: 'driver1', acceptedByName: 'Driver One',
    updatedAt: serverTimestamp()
  }));
  const creator = env.authenticatedContext('creator1', { email_verified: true }).firestore();
  await assertSucceeds(updateDoc(doc(creator, 'orders', 'order-lifecycle'), {
    status: 'completed', updatedAt: serverTimestamp()
  }));
});

test('chat messages are immutable to ordinary users and deletable only by an admin', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'admins', 'admin1'), { createdAt: Timestamp.now() });
    await setDoc(doc(context.firestore(), 'kolwezi_chat', 'message-existing'), {
      channel: 'kolwezi-dispatch', senderUid: 'employee1', senderName: 'Employee One',
      senderRole: 'Employé', message: 'Existing dispatch note', createdAt: Timestamp.now()
    });
  });
  const employee = env.authenticatedContext('employee1', { email_verified: true }).firestore();
  await assertFails(updateDoc(doc(employee, 'kolwezi_chat', 'message-existing'), {
    message: 'Edited note'
  }));
  await assertFails(deleteDoc(doc(employee, 'kolwezi_chat', 'message-existing')));
  const admin = env.authenticatedContext('admin1', { email_verified: true }).firestore();
  await assertSucceeds(deleteDoc(doc(admin, 'kolwezi_chat', 'message-existing')));
});

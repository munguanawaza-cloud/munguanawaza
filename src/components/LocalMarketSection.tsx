import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowUpRight, LoaderCircle, MapPin, MessageCircle, PackageSearch, Search, Store, X } from 'lucide-react';
import { db } from '../lib/firebase';
import type { Language } from '../i18n/translations';

type Listing = {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  priceAmount: number | null;
  currency: 'USD' | 'CDF' | null;
  city: string;
  area: string;
  merchantName: string;
  publicWhatsapp: string;
  availabilityStatus: 'available' | 'unavailable' | 'on_request';
  updatedAt: Date | null;
};

const CATEGORIES = [
  { id: 'all', fr: 'Tout', en: 'All', ar: 'الكل' },
  { id: 'immobilier', fr: 'Immobilier', en: 'Real estate', ar: 'العقارات' },
  { id: 'automobile', fr: 'Automobile', en: 'Automotive', ar: 'السيارات' },
  { id: 'motos', fr: 'Motos', en: 'Motorcycles', ar: 'الدراجات النارية' },
  { id: 'electromenager', fr: 'Électroménager', en: 'Home appliances', ar: 'الأجهزة المنزلية' },
  { id: 'mode', fr: 'Mode', en: 'Fashion', ar: 'الأزياء' },
  { id: 'restauration', fr: 'Restauration', en: 'Food', ar: 'المطاعم' },
  { id: 'services', fr: 'Services', en: 'Services', ar: 'الخدمات' },
  { id: 'construction', fr: 'Construction', en: 'Construction', ar: 'البناء' },
  { id: 'transport', fr: 'Transport', en: 'Transport', ar: 'النقل' },
  { id: 'emploi', fr: 'Emploi', en: 'Jobs', ar: 'الوظائف' },
] as const;

const COPY = {
  fr: {
    kicker: 'LE MARCHÉ LOCAL · KOLWEZI', title: 'Trouvez ce dont vous avez besoin à Kolwezi',
    subtitle: 'Produits et services proposés par les commerçants locaux.',
    search: 'Rechercher un produit, un service ou un commerçant…', loading: 'Chargement des annonces…',
    unavailable: 'Le marché est momentanément indisponible. Réessayez dans un instant.',
    empty: 'Aucune annonce publiée pour le moment.',
    emptyHint: 'Les annonces validées apparaîtront ici. Aucune offre fictive n’est affichée.',
    results: 'annonces', view: 'Voir les détails', priceOnRequest: 'Prix à confirmer auprès du vendeur',
    available: 'Disponible', unavailableLabel: 'Indisponible', onRequest: 'Sur demande',
    location: 'Kolwezi, RDC', seller: 'Commerçant', contact: 'Contacter le vendeur sur WhatsApp',
    close: 'Fermer', updated: 'Mise à jour', noDescription: 'Le vendeur n’a pas encore ajouté de description.',
    verify: 'Confirmez le prix, le stock et les modalités avec le vendeur avant tout achat.',
  },
  en: {
    kicker: 'LOCAL MARKET · KOLWEZI', title: 'Find what you need in Kolwezi',
    subtitle: 'Products and services offered by local businesses.',
    search: 'Search for a product, service or business…', loading: 'Loading listings…',
    unavailable: 'The marketplace is temporarily unavailable. Please try again.',
    empty: 'No published listings yet.',
    emptyHint: 'Approved listings will appear here. No sample offers are shown.',
    results: 'listings', view: 'View details', priceOnRequest: 'Confirm price with the seller',
    available: 'Available', unavailableLabel: 'Unavailable', onRequest: 'On request',
    location: 'Kolwezi, DRC', seller: 'Business', contact: 'Contact seller on WhatsApp',
    close: 'Close', updated: 'Updated', noDescription: 'The seller has not added a description yet.',
    verify: 'Confirm price, stock and arrangements with the seller before purchase.',
  },
  ar: {
    kicker: 'السوق المحلي · كولويزي', title: 'اعثر على ما تحتاجه في كولويزي',
    subtitle: 'منتجات وخدمات يقدمها التجار المحليون.',
    search: 'ابحث عن منتج أو خدمة أو متجر…', loading: 'جارٍ تحميل الإعلانات…',
    unavailable: 'السوق غير متاح مؤقتاً. حاول مرة أخرى.',
    empty: 'لا توجد إعلانات منشورة حالياً.',
    emptyHint: 'ستظهر هنا الإعلانات المعتمدة فقط. لا نعرض عروضاً وهمية.',
    results: 'إعلانات', view: 'عرض التفاصيل', priceOnRequest: 'يرجى تأكيد السعر مع البائع',
    available: 'متوفر', unavailableLabel: 'غير متوفر', onRequest: 'حسب الطلب',
    location: 'كولويزي، الكونغو الديمقراطية', seller: 'التاجر', contact: 'تواصل مع البائع عبر واتساب',
    close: 'إغلاق', updated: 'آخر تحديث', noDescription: 'لم يضف البائع وصفاً بعد.',
    verify: 'يرجى تأكيد السعر والمخزون والتفاصيل مع البائع قبل الشراء.',
  },
} as const;

function safeText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function toDate(value: unknown): Date | null {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const method = (value as { toDate?: () => Date }).toDate;
    if (typeof method === 'function') {
      const result = method();
      return Number.isNaN(result.getTime()) ? null : result;
    }
  }
  return null;
}

function parseListing(id: string, value: Record<string, unknown>): Listing | null {
  const title = safeText(value.title, 120);
  const city = safeText(value.city, 80);
  const amount = value.priceAmount;
  const currency = value.currency;
  if (!title || city.toLowerCase() !== 'kolwezi') return null;
  return {
    id,
    title,
    description: safeText(value.description, 3000),
    categoryId: safeText(value.categoryId, 80).toLowerCase(),
    priceAmount: typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : null,
    currency: currency === 'USD' || currency === 'CDF' ? currency : null,
    city,
    area: safeText(value.area, 120),
    merchantName: safeText(value.merchantName, 100),
    publicWhatsapp: safeText(value.publicWhatsapp, 32),
    availabilityStatus: value.availabilityStatus === 'unavailable' || value.availabilityStatus === 'on_request'
      ? value.availabilityStatus : 'available',
    updatedAt: toDate(value.updatedAt),
  };
}

function whatsappUrl(phone: string, listing: Listing, lang: Language): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  const message = lang === 'ar'
    ? 'مرحباً، أستفسر عن الإعلان: ' + listing.title + ' (' + listing.id + ')'
    : lang === 'en'
      ? 'Hello, I am interested in this listing: ' + listing.title + ' (' + listing.id + ')'
      : 'Bonjour, je suis intéressé(e) par cette annonce : ' + listing.title + ' (' + listing.id + ')';
  return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
}

export function LocalMarketSection({ lang, isRtl }: { lang: Language; isRtl: boolean }) {
  const copy = COPY[lang];
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [selected, setSelected] = useState<Listing | null>(null);

  useEffect(() => {
    const listingsQuery = query(
      collection(db, 'listings'),
      where('publicationStatus', '==', 'published'),
      limit(60)
    );
    const unsubscribe = onSnapshot(
      listingsQuery,
      (snapshot) => {
        const next = snapshot.docs
          .map((item) => parseListing(item.id, item.data()))
          .filter((item): item is Listing => item !== null)
          .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
        setListings(next);
        setLoadError(false);
        setLoading(false);
      },
      () => {
        setLoadError(true);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!selected) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selected]);

  const visibleListings = useMemo(() => {
    const term = searchText.trim().toLocaleLowerCase();
    return listings.filter((item) => {
      const matchesCategory = activeCategory === 'all' || item.categoryId === activeCategory;
      const searchable = [item.title, item.description, item.area, item.merchantName].join(' ').toLocaleLowerCase();
      return matchesCategory && (!term || searchable.includes(term));
    });
  }, [listings, searchText, activeCategory]);

  const formatPrice = (item: Listing) => {
    if (item.priceAmount === null || !item.currency) return copy.priceOnRequest;
    const amount = new Intl.NumberFormat(lang === 'ar' ? 'ar' : lang === 'en' ? 'en-US' : 'fr-FR', {
      maximumFractionDigits: 2,
    }).format(item.priceAmount);
    return amount + ' ' + item.currency;
  };

  const availabilityLabel = (status: Listing['availabilityStatus']) =>
    status === 'unavailable' ? copy.unavailableLabel : status === 'on_request' ? copy.onRequest : copy.available;

  return (
    <section id="local-market" aria-labelledby="local-market-heading" dir={isRtl ? 'rtl' : 'ltr'} className="border-t border-white/10 bg-[#080808] py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#D4AF37]">{copy.kicker}</p>
          <h2 id="local-market-heading" className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">{copy.title}</h2>
          <p className="mt-3 text-sm leading-relaxed text-neutral-400 sm:text-base">{copy.subtitle}</p>
        </div>

        <div className="mt-8 flex flex-col gap-4">
          <label className="relative block max-w-2xl">
            <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" aria-hidden="true" />
            <input type="search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder={copy.search} aria-label={copy.search} className="min-h-12 w-full rounded-2xl border border-white/15 bg-[#111111] py-3 pe-4 ps-11 text-sm text-white outline-none transition focus:border-[#D4AF37]/70 focus:ring-2 focus:ring-[#D4AF37]/15" />
          </label>
          <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Marketplace categories">
            {CATEGORIES.map((category) => (
              <button key={category.id} type="button" onClick={() => setActiveCategory(category.id)} aria-pressed={activeCategory === category.id} className={activeCategory === category.id ? 'shrink-0 rounded-full border border-[#D4AF37] bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-black' : 'shrink-0 rounded-full border border-white/15 bg-[#111111] px-4 py-2 text-xs font-semibold text-neutral-300 hover:border-[#D4AF37]/60 hover:text-white'}>
                {category[lang]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-7 flex items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">{loading ? copy.loading : visibleListings.length + ' ' + copy.results}</p>
          <div className="flex items-center gap-1.5 text-xs text-neutral-500"><MapPin className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />{copy.location}</div>
        </div>

        {loading ? (
          <div className="mt-8 flex min-h-48 items-center justify-center gap-3 text-sm text-neutral-400"><LoaderCircle className="h-5 w-5 animate-spin text-[#D4AF37]" aria-hidden="true" />{copy.loading}</div>
        ) : loadError ? (
          <div role="status" className="mt-8 rounded-2xl border border-amber-500/25 bg-amber-950/20 p-6 text-sm text-amber-100">{copy.unavailable}</div>
        ) : visibleListings.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-white/15 bg-[#101010] px-6 py-12 text-center">
            <PackageSearch className="mx-auto h-10 w-10 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="mt-4 text-base font-semibold text-white">{copy.empty}</h3>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-neutral-500">{copy.emptyHint}</p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleListings.map((item) => (
              <article key={item.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#111111] transition hover:border-[#D4AF37]/45">
                <div className="flex h-36 items-center justify-center border-b border-white/5 bg-gradient-to-br from-[#1a1a1a] to-[#0b0b0b]"><PackageSearch className="h-10 w-10 text-[#D4AF37]/80" aria-hidden="true" /></div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="line-clamp-2 min-h-12 text-base font-semibold text-white">{item.title}</h3>
                    <span className="shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-neutral-400">{availabilityLabel(item.availabilityStatus)}</span>
                  </div>
                  <p className="mt-3 text-lg font-bold text-[#D4AF37]">{formatPrice(item)}</p>
                  <div className="mt-3 flex items-center gap-1.5 text-xs text-neutral-500"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{item.area ? item.area + ', Kolwezi' : 'Kolwezi'}</div>
                  <button type="button" onClick={() => setSelected(item)} className="mt-5 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#D4AF37]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]">
                    {copy.view}<ArrowUpRight className={'h-3.5 w-3.5 ' + (isRtl ? '-scale-x-100' : '')} aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="listing-dialog-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#111111] p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-xs font-semibold tracking-wider text-[#D4AF37]">{copy.seller}</p><h3 id="listing-dialog-title" className="mt-2 text-xl font-bold text-white">{selected.title}</h3></div>
              <button type="button" onClick={() => setSelected(null)} aria-label={copy.close} className="rounded-full border border-white/15 p-2 text-neutral-300 hover:text-white"><X className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            <p className="mt-5 text-2xl font-bold text-[#D4AF37]">{formatPrice(selected)}</p>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-neutral-300">{selected.description || copy.noDescription}</p>
            <div className="mt-5 space-y-2 border-t border-white/10 pt-4 text-sm text-neutral-400">
              <p className="flex items-center gap-2"><Store className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />{selected.merchantName || copy.seller}</p>
              <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />{selected.area ? selected.area + ', Kolwezi' : 'Kolwezi, DRC'}</p>
              {selected.updatedAt && <p className="text-xs">{copy.updated}: {selected.updatedAt.toLocaleDateString(lang === 'ar' ? 'ar' : lang === 'en' ? 'en-US' : 'fr-FR')}</p>}
            </div>
            <p className="mt-5 rounded-xl bg-white/5 p-3 text-xs leading-relaxed text-neutral-400">{copy.verify}</p>
            {whatsappUrl(selected.publicWhatsapp, selected, lang) && (
              <a href={whatsappUrl(selected.publicWhatsapp, selected, lang) ?? undefined} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#D4AF37] px-5 py-3 text-sm font-bold text-black transition hover:brightness-110">
                <MessageCircle className="h-4 w-4" aria-hidden="true" />{copy.contact}<ArrowUpRight className={'h-4 w-4 ' + (isRtl ? '-scale-x-100' : '')} aria-hidden="true" />
              </a>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

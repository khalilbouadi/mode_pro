import { useSyncExternalStore } from 'react'

export type Lang = 'ar' | 'fr'

const subs = new Set<() => void>()
const notify = () => subs.forEach(f => f())
const sub = (cb: () => void) => { subs.add(cb); return () => subs.delete(cb) }

const initialLang = (): Lang => {
  try {
    return localStorage.getItem('mp_lang') === 'fr' ? 'fr' : 'ar'
  } catch {
    return 'ar'
  }
}

let currentLang: Lang = initialLang()

export function applyLangToDoc(lang: Lang) {
  if (typeof document === 'undefined') return
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
}

applyLangToDoc(currentLang)

export function getLang(): Lang { return currentLang }

export function setLang(lang: Lang) {
  if (currentLang === lang) return
  currentLang = lang
  try { localStorage.setItem('mp_lang', lang) } catch { /* ignore */ }
  applyLangToDoc(lang)
  notify()
}

export function useLang(): Lang {
  return useSyncExternalStore(sub, getLang, () => 'ar' as Lang)
}

export const isFr = () => currentLang === 'fr'

type DictEntry = { ar: string; fr: string }

const DICT: Record<string, DictEntry> = {
  // Navigation
  'nav.home': { ar: 'الرئيسية', fr: 'Accueil' },
  'nav.homeFull': { ar: 'لوحة التحكم', fr: 'Tableau de bord' },
  'nav.pos': { ar: 'نقطة البيع', fr: 'Caisse POS' },
  'nav.posFull': { ar: 'نقطة البيع والكاشير', fr: 'Point de vente' },
  'nav.stock': { ar: 'المخزون', fr: 'Stock' },
  'nav.stockFull': { ar: 'المخزون والمقاسات', fr: 'Stock et tailles' },
  'nav.sales': { ar: 'الفواتير', fr: 'Ventes' },
  'nav.salesFull': { ar: 'الفواتير والمبيعات', fr: 'Tickets et ventes' },
  'nav.customers': { ar: 'الزبائن', fr: 'Clients' },
  'nav.customersFull': { ar: 'الزبائن والكريدي', fr: 'Clients et crédits' },
  'nav.register': { ar: 'الصندوق', fr: 'Caisse' },
  'nav.registerFull': { ar: 'الصندوق والإغلاق', fr: 'Caisse et clôture' },
  'nav.suppliers': { ar: 'المورّدون', fr: 'Fournisseurs' },
  'nav.suppliersFull': { ar: 'المورّدون والمشتريات', fr: 'Fournisseurs et achats' },
  'nav.expenses': { ar: 'المصاريف', fr: 'Dépenses' },
  'nav.expensesFull': { ar: 'المصاريف', fr: 'Dépenses' },
  'nav.reports': { ar: 'التقارير', fr: 'Rapports' },
  'nav.reportsFull': { ar: 'تقارير الأرباح', fr: 'Rapports de bénéfices' },
  'nav.settings': { ar: 'الإعدادات', fr: 'Paramètres' },
  'nav.settingsFull': { ar: 'الإعدادات', fr: 'Paramètres' },
  'nav.more': { ar: 'المزيد', fr: 'Plus' },

  // Header & Roles
  'role.owner': { ar: 'صاحب المحل / مدير', fr: 'Gérant / Propriétaire' },
  'role.manager': { ar: 'مدير', fr: 'Manager' },
  'role.worker': { ar: 'عامل / بائع', fr: 'Employé / Vendeur' },
  'header.search': { ar: 'ابحث عن قطعة بالاسم أو المرجع أو الباركود…', fr: 'Rechercher un article, réf. ou code-barres…' },
  'header.stockAlerts': { ar: 'تنبيهات المخزون', fr: 'Alertes de stock' },
  'sync.synced': { ar: 'متزامن مع الحاسوب', fr: 'Synchronisé avec le PC' },
  'sync.syncedShort': { ar: 'متزامن', fr: 'Synchronisé' },
  'sync.syncing': { ar: 'جارٍ المزامنة…', fr: 'Synchronisation…' },
  'sync.offline': { ar: 'لا اتصال بالحاسوب', fr: 'Hors ligne (PC)' },
  'sync.offlineShort': { ar: 'دون اتصال بالحاسوب', fr: 'PC hors ligne' },
  'sync.connecting': { ar: 'جارٍ الاتصال…', fr: 'Connexion…' },
  'sync.pending': { ar: 'بانتظار الإرسال', fr: 'en attente' },
  'sync.latency': { ar: 'زمن الاستجابة', fr: 'Latence' },
  'sync.now': { ar: 'مزامنة الآن', fr: 'Synchroniser' },
  'sync.test': { ar: 'اختبار الاتصال', fr: 'Tester la connexion' },
  'sync.testOk': { ar: 'الاتصال ممتاز', fr: 'Connexion réussie' },
  'sync.testFail': { ar: 'تعذّر الوصول إلى الحاسوب', fr: 'PC inaccessible' },

  // Dashboard
  'dash.morning': { ar: 'صباح الخير', fr: 'Bonjour' },
  'dash.afternoon': { ar: 'مساء الخير', fr: 'Bon après-midi' },
  'dash.evening': { ar: 'مساء النور', fr: 'Bonsoir' },
  'dash.summary': { ar: 'ملخص أداء', fr: 'Résumé du jour pour' },
  'dash.today': { ar: 'اليوم', fr: "aujourd'hui" },
  'dash.quickSale': { ar: 'فاتورة سريعة', fr: 'Vente rapide' },
  'dash.exchange': { ar: 'استبدال / إرجاع', fr: 'Échange / Retour' },
  'dash.exchangeShort': { ar: 'استبدال', fr: 'Échange' },
  'dash.addItem': { ar: 'إضافة قطعة', fr: 'Ajouter' },
  'dash.auditStock': { ar: 'جرد المقاسات', fr: 'Inventaire' },
  'dash.auditShort': { ar: 'جرد', fr: 'Inventaire' },
  'dash.revenue': { ar: 'رقم الأعمال اليوم (صافي المبيعات)', fr: "Chiffre d'affaires du jour" },
  'dash.revenueHidden': { ar: 'رقم الأعمال مخفي', fr: "Chiffre d'affaires masqué" },
  'dash.revenueHiddenSub': { ar: 'متاح للمدير فقط', fr: 'Réservé au manager' },
  'dash.yesterday': { ar: 'أمس', fr: 'Hier' },
  'dash.vsYesterday': { ar: 'مقارنة بأمس', fr: 'vs hier' },
  'dash.tickets': { ar: 'التذاكر', fr: 'Tickets' },
  'dash.ticket': { ar: 'تذكرة', fr: 'ticket' },
  'dash.cash': { ar: 'نقداً', fr: 'Espèces' },
  'dash.avgBasket': { ar: 'متوسط السلة', fr: 'Panier moyen' },
  'dash.estProfit': { ar: 'الربح التقديري', fr: 'Bénéfice estimé' },
  'dash.piecesSold': { ar: 'القطع المباعة', fr: 'Articles vendus' },
  'dash.piece': { ar: 'قطعة', fr: 'pièce' },
  'dash.returns': { ar: 'مرتجعات', fr: 'Retours' },
  'dash.noReturns': { ar: 'لا مرتجعات اليوم', fr: "Aucun retour aujourd'hui" },
  'dash.hourly': { ar: 'المبيعات حسب الساعة', fr: 'Ventes par heure' },
  'dash.hourlySub': { ar: 'اليوم مقارنة بمتوسط آخر 7 أيام', fr: "Aujourd'hui vs moyenne sur 7 jours" },
  'dash.peak': { ar: 'الذروة', fr: 'Pic' },
  'dash.todayLabel': { ar: 'اليوم', fr: "Aujourd'hui" },
  'dash.weekAvg': { ar: 'متوسط الأسبوع', fr: 'Moyenne 7j' },
  'dash.byCat': { ar: 'المبيعات حسب الصنف', fr: 'Ventes par catégorie' },
  'dash.last7Days': { ar: 'آخر 7 أيام', fr: '7 derniers jours' },
  'dash.noSales': { ar: 'لا مبيعات بعد', fr: 'Aucune vente pour le moment' },
  'dash.alertsTitle': { ar: 'تنبيهات المقاسات', fr: 'Alertes stock & tailles' },
  'dash.alert': { ar: 'تنبيه', fr: 'alerte' },
  'dash.allOk': { ar: 'كل المقاسات متوفرة', fr: 'Toutes les tailles sont disponibles' },
  'dash.size': { ar: 'مقاس', fr: 'Taille' },
  'dash.out': { ar: 'نفد', fr: 'Épuisé' },
  'dash.only': { ar: 'فقط', fr: 'rest.' },
  'dash.showAllAlerts': { ar: 'عرض كل التنبيهات', fr: 'Voir toutes les alertes' },
  'dash.bestTitle': { ar: 'الأكثر مبيعاً هذا الأسبوع', fr: 'Meilleures ventes (7j)' },
  'dash.sold': { ar: 'مبيعة', fr: 'vendu(s)' },
  'dash.managerOnly': { ar: 'صلاحية المدير مطلوبة لعرض الإحصائيات المالية', fr: 'Autorisation manager requise pour les données financières' },

  // Settings
  'set.title': { ar: 'الإعدادات', fr: 'Paramètres' },
  'set.langTitle': { ar: 'اللغة والعملة', fr: 'Langue et devise' },
  'set.langSub': { ar: 'تبديل لغة الواجهة وتحديد العملة الافتراضية للتطبيق', fr: "Changer la langue de l'interface et la devise par défaut" },
  'set.langLabel': { ar: 'لغة الواجهة', fr: "Langue de l'interface" },
  'set.currencyLabel': { ar: 'العملة', fr: 'Devise' },
  'set.currencyLocked': { ar: 'تغيير العملة يتطلب صلاحية «تغيير العملة»', fr: 'Le changement de devise nécessite la permission dédiée' },
  'set.currencySaved': { ar: 'تم تغيير العملة', fr: 'Devise mise à jour' },
  'set.save': { ar: 'حفظ', fr: 'Enregistrer' },
  'set.saved': { ar: 'حُفظت الإعدادات', fr: 'Paramètres enregistrés' },
  'set.perms': { ar: 'الصلاحيات', fr: 'Permissions' },
  'set.role': { ar: 'الدور', fr: 'Rôle' },
  'set.editPerms': { ar: 'تعديل الصلاحيات', fr: 'Modifier permissions' },
  'set.addUser': { ar: 'إضافة عامل / بائع', fr: 'Ajouter un employé' },
  'set.whoSwitch': { ar: 'تبديل المستخدم الحالي', fr: "Changer d'utilisateur" },
  'set.ownerOnly': { ar: 'لصاحب المحل / المدير فقط', fr: 'Réservé au gérant' },

  // Permissions labels
  'perm.viewDashboard': { ar: 'عرض لوحة التحكم الرئيسية', fr: 'Voir le tableau de bord' },
  'perm.viewRevenue': { ar: 'رؤية رقم الأعمال والأرباح', fr: "Voir le chiffre d'affaires et bénéfices" },
  'perm.viewReports': { ar: 'الدخول لتقارير الأرباح', fr: 'Accéder aux rapports de bénéfices' },
  'perm.manageStock': { ar: 'تعديل السلع والمخزون', fr: 'Gérer les articles et le stock' },
  'perm.manageSuppliers': { ar: 'إدارة المورّدين والمشتريات', fr: 'Gérer fournisseurs et achats' },
  'perm.manageExpenses': { ar: 'إدارة المصاريف', fr: 'Gérer les dépenses' },
  'perm.manageSettings': { ar: 'إدارة الإعدادات والمستخدمين', fr: 'Gérer paramètres et utilisateurs' },
  'perm.changeCurrency': { ar: 'تغيير عملة التطبيق', fr: 'Changer la devise' },
  'perm.giveBigDiscount': { ar: 'منح تخفيض أكثر من 20%', fr: 'Accorder une remise > 20%' },
  'perm.voidSales': { ar: 'إلغاء الفواتير', fr: 'Annuler des ventes' },

  // Gates
  'gate.restricted': { ar: 'لا تملك صلاحية الوصول إلى هذه الصفحة', fr: "Vous n'avez pas la permission d'accéder à cette page" },
  'gate.askManager': { ar: 'اطلب من المدير تفعيل الصلاحية لحسابك.', fr: 'Demandez au manager d’activer cette permission.' },
  'gate.whoTitle': { ar: 'من يعمل الآن؟', fr: 'Qui utilise la caisse ?' },
  'gate.whoSub': { ar: 'يُسجَّل اسمك وتُطبَّق صلاحياتك تلقائياً', fr: 'Votre nom est enregistré et vos permissions appliquées' },
  'gate.ownerBtn': { ar: 'صاحب المحل / المدير', fr: 'Gérant / Propriétaire' },
  'gate.back': { ar: 'رجوع', fr: 'Retour' },
  'gate.enterPin': { ar: 'أدخل رمزك', fr: 'Entrez votre code PIN' },
}

export function t(key: string): string {
  const entry = DICT[key]
  if (!entry) return key
  return entry[currentLang]
}

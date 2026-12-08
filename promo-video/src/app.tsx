import type { App } from './Scenes';

const SKY = '#38BDF8';
export const APP: App = {
  name: 'ModePro', latin: true,
  tagline: 'تسيير محلات الملابس والأحذية',
  url: 'app.riyadhiyati.com/modepro',
  foot: 'الملابس • الأحذية • الإكسسوارات • دون إنترنت • الهاتف والحاسوب',
  capBg: 'rgba(0,20,40,0.8)',
  qs: [
    { text: 'كم بقي من مقاس 40 بالأسود؟', icon: '👟' },
    { text: 'ومن أخذ بالكريدي؟', icon: '📒' },
    { text: 'وكم ربحت اليوم؟', icon: '💰' },
  ],
  shots: [
    { id: 'stock', kicker: 'المخزون', title: 'جدول المقاسات والألوان', kind: 'laptop', src: 'shots/mp_stock.png',
      lens: { at: 0.3, r: [15, 500, 1140, 285], y: 1010, w: 980 },
      chips: [{ at: 0.65, text: 'تنبيه قبل نفاد أي مقاس', icon: '⚠️', y: 1300, bg: '#FBBF24' }] },
    { id: 'pos', kicker: 'نقطة البيع', title: 'بالباركود أو بكاميرا الهاتف', kind: 'duo', src: 'shots/mp_pos.png', phone: 'shots/mp_m_pos.png',
      chips: [
        { at: 0.35, text: 'قارئ الباركود', icon: '🔫', x: 0, y: 1200 },
        { at: 0.5, text: 'كاميرا الهاتف', icon: '📷', x: 0, y: 1320 },
        { at: 0.7, text: 'التذكرة جاهزة', icon: '🧾', x: 0, y: 1440, bg: SKY },
      ] },
    { id: 'exchange', kicker: 'الإرجاع والاستبدال', title: 'بالمقاس الصحيح، في ثوانٍ', kind: 'laptop', src: 'shots/mp_exchange.png', zoom: { fx: 0.55, fy: 0.3, z: 1.35, at: 8 },
      chips: [
        { at: 0.3, text: 'إرجاع', icon: '↩️', x: 1, y: 1230 },
        { at: 0.45, text: 'استبدال المقاس', icon: '🔁', x: 0, y: 1230 },
      ] },
    { id: 'labels', kicker: 'ملصقات الباركود', title: 'لكل قطعة ملصقها', kind: 'label', phone: 'shots/mp_m_stock.png',
      label: { name: 'حذاء رياضي أطفال', sub: 'أبيض', size: '32', sku: 'MP-1008-32' } },
    { id: 'credit', kicker: 'الكريدي والموردون', title: 'لا دين يضيع', kind: 'laptop', src: 'shots/mp_customers.png',
      lens: { at: 0.2, r: [130, 355, 920, 250], y: 1000, w: 960 },
      chips: [
        { at: 0.35, text: 'كريدي الزبائن', icon: '📒', x: 1, y: 1300 },
        { at: 0.55, text: 'ديون الموردين', icon: '🚚', x: 0, y: 1300 },
        { at: 0.75, text: 'وصولات الاستلام', icon: '🧾', y: 1420 },
      ] },
    { id: 'register', kicker: 'البائعون والصندوق', title: 'لكل بائع رمزه', kind: 'laptop', src: 'shots/mp_register.png', zoom: { fx: 0.45, fy: 0.3, z: 1.3, at: 8 },
      chips: [
        { at: 0.25, text: 'رمز سرّي لكل بائع', icon: '🔑', y: 1230 },
        { at: 0.55, text: 'الصندوق يُغلق بتقرير واضح', icon: '🔒', y: 1350, bg: SKY },
      ] },
    { id: 'reports', kicker: 'الأرباح والأجهزة', title: 'أرباحك حسب الصنف والقطعة', kind: 'duo', src: 'shots/mp_reports.png', phone: 'shots/mp_m_home.png', zoom: { fx: 0.5, fy: 0.25, z: 1.25, at: 8 },
      chips: [
        { at: 0.25, text: 'حسب الصنف والقطعة', icon: '📊', x: 0, y: 1220 },
        { at: 0.6, text: 'متزامنان دون إنترنت', icon: '📶', x: 0, y: 1350, bg: SKY },
      ] },
  ],
};

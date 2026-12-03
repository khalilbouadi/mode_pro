export const APP_NAME = 'ModePro'
export const APP_VERSION = __APP_VERSION__
export const CONTACT_PHONE = '0661 61 94 23'
export const WHATSAPP_INTL = '213661619423'
export const PRICE_INFO = 'السعر وطريقة الدفع: عند التواصل عبر الهاتف أو واتساب'
/** مستودع الإصدارات العام (التحديث التلقائي) */
export const RELEASES_REPO = 'khalilbouadi/modepro_releases'
export const waLink = (text: string, intl = WHATSAPP_INTL) => `https://wa.me/${intl}?text=${encodeURIComponent(text)}`

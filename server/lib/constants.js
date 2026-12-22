export const CATEGORIES = [
  { id: 'academic', name: 'Academic Materials', short: 'Academic' },
  { id: 'clothes', name: 'Clothes', short: 'Clothes' },
  { id: 'shoes-bags', name: 'Shoes & Bags', short: 'Shoes & Bags' },
  { id: 'foodstuffs', name: 'Foodstuffs', short: 'Food' },
  { id: 'electronics', name: 'Electronics', short: 'Electronics' },
  { id: 'services', name: 'Services', short: 'Services' }
]
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id)
export const CONDITIONS = ['new', 'like-new', 'good', 'fair']
export const DELIVERY = ['delivery', 'pickup', 'both']
export const MAX_DELIVERY_FEE = 5000
export const DELIVERY_LOCATION_GROUPS = [
  {
    label: 'On Campus',
    options: [
      'Gate 1',
      'Gate 2',
      'Gate 3',
      'College of Medical Sciences',
      'Faculty of Agriculture',
      'Faculty of Education',
      'Faculty of Humanities',
      'Faculty of Management Sciences',
      'Faculty of Science',
      'Faculty of Social Sciences',
      'Boys Hostel',
      'Girls Hostel'
    ]
  },
  {
    label: 'Outside Campus',
    options: ['Biliri Junction', 'Marlians Gate', 'Within Kashere']
  }
]
export const DELIVERY_LOCATIONS = DELIVERY_LOCATION_GROUPS.flatMap((g) => g.options)

/** Paystack Nigeria local processing fee: 1.5% + ₦100 (₦100 waived under ₦2,500), capped at ₦2,000. */
export function calcProcessingFee(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  const fee = Math.round(amount * 0.015) + (amount >= 2500 ? 100 : 0)
  return Math.min(2000, fee)
}

export const COMPLAINT_TYPES = ['not-delivered', 'wrong-item', 'damaged', 'not-as-described', 'other']
export const MATRIC_RE = /^FUK\/[A-Z]{2,4}\/\d{2,4}\/\d{3,4}$/i
export const PHONE_RE = /^0[789][01]\d{8}$/

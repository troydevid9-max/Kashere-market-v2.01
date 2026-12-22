export const conditionOptions = [
  { value: 'new', label: 'Brand New' }, { value: 'like-new', label: 'Like New' }, { value: 'good', label: 'Good' }, { value: 'fair', label: 'Fair' }
]
export const complaintTypes = [
  { value: 'not-delivered', label: 'Item not delivered' }, { value: 'wrong-item', label: 'Wrong item received' },
  { value: 'damaged', label: 'Item damaged' }, { value: 'not-as-described', label: 'Not as described' }, { value: 'other', label: 'Other' }
]
export const ORDER_STATUS = {
  pending_payment: { label: 'Awaiting payment', tone: 'gray' }, paid: { label: 'Paid · in escrow', tone: 'solid' }, shipped: { label: 'On the way', tone: 'info' },
  delivered: { label: 'Delivered', tone: 'info' }, confirmed: { label: 'Completed', tone: '' }, disputed: { label: 'In dispute', tone: 'danger' },
  refunded: { label: 'Refunded', tone: 'gray' }, cancelled: { label: 'Cancelled', tone: 'gray' }
}
export const badgeClass = (tone) => (tone ? `badge badge--${tone}` : 'badge')
export const MAX_DELIVERY_FEE = 5000

export const deliveryLocationGroups = [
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

export const deliveryLocations = deliveryLocationGroups.flatMap((g) => g.options)

/** Paystack Nigeria local processing fee: 1.5% + ₦100 (₦100 waived under ₦2,500), capped at ₦2,000. */
export function calcProcessingFee(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  const fee = Math.round(amount * 0.015) + (amount >= 2500 ? 100 : 0)
  return Math.min(2000, fee)
}

// How many days a paying business can have its money back without giving a
// reason.
//
// None by default (owner's decision, 1 Dec 2026): every plan can start with a
// free 14-day trial, so that is the time to try Kairo, and paying is the
// decision. KAIRO_REFUND_DAYS turns a no-reason window back on if that ever
// changes.
//
// With no window, asking for a refund still reaches a person rather than being
// refused by a screen: the Australian Consumer Law can require a refund (a
// major failure, for one) whatever a policy says, and that is a judgement.
export const refundDays = () => Math.max(0, Math.floor(Number(process.env.KAIRO_REFUND_DAYS || 0)) || 0);

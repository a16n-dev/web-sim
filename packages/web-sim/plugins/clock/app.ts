import { phoneNow } from 'web-sim/runtime'

/**
 * The app's window reads the phone's clock: `Date.now()`, `new Date()` and `Date()` give the time the clock panel
 * set, frozen or running at its speed. Timers, `performance.now` and animation frames keep real time, as they do
 * on a phone whose clock is changed.
 *
 * This wraps whatever `Date` is in place, and the locale plugin wraps whatever it finds, so the phone's time zone and
 * its clock apply together whichever loads first.
 */
const Inner = window.Date
const realNow = Inner.now
window.__webSimRealNow = () => realNow.call(Inner)

// Through the locale plugin's Proxy, if it's in place, onto the real Date.
Inner.now = () => phoneNow()

const ClockDate: DateConstructor = new Proxy(Inner, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length === 0 ? [phoneNow()] : args, newTarget) as Date,
  // `Date()` called as a function: the time now, as a string, in the phone's zone when the locale plugin sets one.
  apply: () => Inner.prototype.toString.call(new Inner(phoneNow())),
})

window.Date = ClockDate
Object.defineProperty(Inner.prototype, 'constructor', { value: ClockDate, writable: true, configurable: true, enumerable: false })

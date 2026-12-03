import type { Guide } from '@/data/trips';

/**
 * A city guide as a web page, the kind an app's content team publishes and the app shows in a WebView. It talks to
 * the app through `window.ReactNativeWebView`: saving a place and booking a table post to the app, and the app
 * answers with `postMessage`. Its form has a text field, a `<select>`, a date and a time input, so the drawn
 * keyboard, the action sheet and the date prompts all come up from inside the page.
 */
export function guidePage(guide: Guide) {
  const places = PLACES[guide.slug] ?? PLACES.default;
  return `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
  :root { color-scheme: light dark; --bg: #fff; --text: #14181B; --muted: #5E6A71; --card: #F4F1EA; --tint: #0E5E6F; --on-tint: #fff; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0F1416; --text: #F2EFE8; --muted: #9BA6AC; --card: #1A2124; --tint: #4FB3C4; --on-tint: #0F1416; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.45 -apple-system, system-ui, Roboto, sans-serif; background: var(--bg); color: var(--text); }
  header { padding: 28px 20px 36px; color: #fff; background: linear-gradient(135deg, ${guide.colors[0]}, ${guide.colors[1]}); }
  header small { letter-spacing: .12em; font-weight: 700; opacity: .85; }
  h1 { font: 800 40px/1.1 Georgia, serif; margin: 6px 0; }
  main { padding: 8px 16px 40px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 24px 4px 10px; }
  .place { background: var(--card); border-radius: 16px; padding: 14px 16px; margin-bottom: 10px; display: flex; gap: 12px; align-items: center; }
  .place div { flex: 1; }
  .place b { display: block; }
  .place span { color: var(--muted); font-size: 14px; }
  button { font: inherit; font-weight: 600; border: 0; border-radius: 12px; padding: 10px 14px; background: var(--tint); color: var(--on-tint); }
  button.saved { background: transparent; color: var(--tint); box-shadow: inset 0 0 0 1.5px var(--tint); }
  form { background: var(--card); border-radius: 16px; padding: 16px; display: grid; gap: 10px; }
  label { font-size: 13px; font-weight: 600; color: var(--muted); }
  input, select, textarea { font: inherit; width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--muted) 40%, transparent); background: var(--bg); color: var(--text); }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  #status { min-height: 1.4em; color: var(--tint); font-weight: 600; }
  a { color: var(--tint); }
  #hello { opacity: .9; }
</style>
</head>
<body>
<header>
  <small>WAYFARER GUIDES</small>
  <h1>${guide.city}</h1>
  <div id="hello">${guide.blurb}</div>
</header>
<main>
  <h2>Places to save</h2>
  ${places.map((place, index) => `<div class="place"><div><b>${place.name}</b><span>${place.kind}</span></div><button id="save-${index}" data-name="${place.name}" onclick="save(this)">Save</button></div>`).join('')}
  <h2>Book a table</h2>
  <form id="book" onsubmit="book(event)">
    <div><label for="name">Name</label><input id="name" autocomplete="name" placeholder="Your name" enterkeyhint="next" required></div>
    <div><label for="restaurant">Restaurant</label>
      <select id="restaurant">${places.filter((place) => place.kind.includes('food') || place.kind.includes('Restaurant')).map((place) => `<option>${place.name}</option>`).join('') || '<option>Chef’s table</option>'}<option disabled>Fully booked tonight</option></select>
    </div>
    <div class="row">
      <div><label for="date">Date</label><input id="date" type="date"></div>
      <div><label for="time">Time</label><input id="time" type="time" value="19:30"></div>
    </div>
    <div><label for="notes">Notes</label><textarea id="notes" rows="2" placeholder="Allergies, a birthday…"></textarea></div>
    <button id="book-submit" type="submit">Request booking</button>
    <div id="status"></div>
  </form>
  <h2>More</h2>
  <p>Read about ${guide.city} on <a id="wiki" href="${guide.url}">Wikipedia</a>, or <a id="call" href="tel:+15550100200">call the concierge</a>.</p>
  <p><button id="ask" type="button" onclick="ask()">Is it safe to drink the tap water?</button></p>
</main>
<script>
  function post(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  function save(button) {
    const saved = button.classList.toggle('saved');
    button.textContent = saved ? 'Saved' : 'Save';
    post({ type: saved ? 'save' : 'unsave', name: button.dataset.name });
  }
  function book(event) {
    event.preventDefault();
    const value = (id) => document.getElementById(id).value;
    if (!value('date')) { alert('Pick a date for your booking.'); return; }
    post({ type: 'book', name: value('name'), restaurant: value('restaurant'), date: value('date'), time: value('time'), notes: value('notes') });
    document.getElementById('status').textContent = 'Sending…';
  }
  function ask() {
    if (confirm('Ask a local? A Wayfarer host will reply in the app.')) post({ type: 'ask' });
  }
  // The app answers here: on iOS on window, on Android on document.
  function onAppMessage(event) {
    const message = JSON.parse(event.data);
    if (message.type === 'booked') document.getElementById('status').textContent = 'Booked! Confirmation ' + message.code;
  }
  window.addEventListener('message', onAppMessage);
  document.addEventListener('message', onAppMessage);
</script>
</body>
</html>`;
}

const PLACES: Record<string, { name: string; kind: string }[]> = {
  lisbon: [
    { name: 'Miradouro da Graça', kind: 'Viewpoint' },
    { name: 'Cervejaria do Cais', kind: 'Seafood restaurant' },
    { name: 'Pastelaria Alfama', kind: 'Bakery · food' },
    { name: 'LX Factory', kind: 'Market' },
  ],
  kyoto: [
    { name: 'Fushimi Inari', kind: 'Shrine' },
    { name: 'Gion Kappo Hana', kind: 'Kaiseki restaurant' },
    { name: 'Nishiki Market', kind: 'Street food' },
  ],
  reykjavik: [
    { name: 'Hallgrímskirkja', kind: 'Church' },
    { name: 'Harbour Grill', kind: 'Restaurant' },
    { name: 'Sky Lagoon', kind: 'Hot pool' },
  ],
  default: [
    { name: 'The old market', kind: 'Street food' },
    { name: 'Rooftop bar', kind: 'Restaurant' },
    { name: 'City museum', kind: 'Museum' },
  ],
};

// The small window draws what it is told and reports taps. It holds no state, no timer and no sound.
const $ = (id) => document.getElementById(id);
let shown = null;

function draw(m) {
  shown = m;
  document.documentElement.lang = m.lang;
  document.documentElement.dir = m.rtl ? 'rtl' : 'ltr';
  $('dot').className = m.dot || 'none';
  $('title').textContent = m.title || '';
  $('sub').textContent = m.sub || '';
  for (const key of ['primary', 'secondary']) {
    const b = $(key);
    const spec = m[key];
    b.hidden = !spec;
    b.textContent = spec ? spec.label : '';
  }
}

$('primary').addEventListener('click', () => { if (shown && shown.primary) window.widget.press(shown.primary.id); });
$('secondary').addEventListener('click', () => { if (shown && shown.secondary) window.widget.press(shown.secondary.id); });
window.widget.onShow(draw);
window.widget.ready();

'use strict';

const find = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const format = n => n.toLocaleString('en-US');
const icon = id => `<svg aria-hidden="true" class="icon"><use href="#${id}"/></svg>`;
const contents = find('#contents');
const toggle = find('.nav-toggle');
const links = all('#contents a[href^="#"]');
const sections = links.map(link => find(link.hash));
const progress = find('#progress');

function menu(open) {
  contents.classList.toggle('visible', open);
  toggle.setAttribute('aria-expanded', open);
  toggle.setAttribute('aria-label', open ? 'Hide contents' : 'Show contents');
}
toggle.addEventListener('click', () => {
  const opening = !contents.classList.contains('visible');
  menu(opening);
  if (opening) find('[aria-current]', contents)?.focus({preventScroll:true});
});
document.addEventListener('click', e => {
  if (!toggle.contains(e.target) && (!contents.contains(e.target) || e.target.closest('a'))) menu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && contents.classList.contains('visible')) {
    menu(false);
    toggle.focus();
  }
});
document.addEventListener('focusin', e => {
  if (!contents.contains(e.target) && e.target !== toggle) menu(false);
});
function scrollPosition() {
  const max = document.documentElement.scrollHeight - innerHeight;
  const fraction = Math.min(1, Math.max(0, scrollY / max));
  progress.style.transform = `scaleX(${fraction})`;
  let active = sections.reduce((index, el, i) => el.getBoundingClientRect().top < 145 ? i : index, 0);
  if (fraction > .998) active = sections.length - 1;
  if (!links[active].hasAttribute('aria-current')) {
    links.forEach(a => a.removeAttribute('aria-current'));
    links[active].setAttribute('aria-current', 'location');
  }
}
window.addEventListener('scroll', scrollPosition, {passive:true});
new ResizeObserver(scrollPosition).observe(document.body);

function switchButtons(selector, change) {
  const buttons = all(selector);
  buttons.forEach(button => button.addEventListener('click', () => {
    buttons.forEach(b => b.setAttribute('aria-pressed', b === button));
    change(button);
  }));
}
switchButtons('[data-reference]', button => {
  const withRef = button.dataset.reference === 'true';
  all('.track .reference').forEach(el => el.hidden = !withRef);
  find('.prompt').classList.toggle('conditioned', withRef);
  const prefix = withRef ? 161 + 222 : 61;
  find('#prefix').textContent = prefix;
  find('#remaining').textContent = format(2048 - prefix);
  find('#prompt-help').textContent = withRef
    ? 'The example recording says “The brain adapts to prism glasses and similar input shifts relatively quickly.” Its transcript comes first, followed by the rain sentence.'
    : 'Switch to “With reference” to add a 4.44-second voice example and its transcript.';
});
find('.shard-grid').innerHTML = '<i></i>'.repeat(240);

const codeRange = find('#code-range');
const levels = find('#levels');
levels.innerHTML = '<i></i>'.repeat(32);
function showCode() {
  const index = +codeRange.value;
  const code = homeCodes[index];
  // NeuCodec uses the lowest-order base-four digit for the first FSQ axis.
  const digits = Array.from({length:8}, (_, i) => (code >> (i * 2)) & 3);
  Array.from(levels.children).forEach((cell, i) => {
    cell.classList.toggle('active', digits[i % 8] === 3 - Math.floor(i / 8));
  });
  find('#code-id').textContent = format(code);
  find('#model-id').textContent = format(code + 100358);
  find('#code-time').textContent = (index / 50).toFixed(2) + ' s';
  find('#code-count').textContent = `Frame ${index + 1} of ${homeCodes.length}`;
  codeRange.setAttribute('aria-valuetext', `Frame ${index + 1}, levels ${digits.join(', ')}, code ${code}`);
}
codeRange.addEventListener('input', showCode);
showCode();

// The trace contains all 155 validation measurements, in notebook order.
const chart = find('#curve');
const plot = find('.plot');
const lossRange = find('#loss-range');
let metric = 1;
let points = [];
function renderChart() {
  const width = plot.clientWidth, height = plot.clientHeight;
  const left = parseFloat(getComputedStyle(plot).getPropertyValue('--left'));
  const right = width - parseFloat(getComputedStyle(plot).getPropertyValue('--right'));
  const top = 15, bottom = height - 28;
  const ticks = metric === 1 ? [8.01,8.02,8.03,8.04,8.05] : [1.5,1.7,1.9,2.1,2.3];
  const x = step => left + (step - 64600) / 15400 * (right - left);
  const y = value => bottom - (value - ticks[0]) / (ticks[4] - ticks[0]) * (bottom - top);
  chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const grid = ticks.map(value =>
    `<path d="M${left} ${y(value)}H${right}" stroke="#dfddd6" stroke-dasharray="3 4"/>
     <text x="${left-9}" y="${y(value)+3}" text-anchor="end">${value.toFixed(metric === 1 ? 2 : 1)}</text>`).join('');
  const labels = [65000,70000,75000,80000].map(step =>
    `<text x="${x(step)}" y="${height-5}" text-anchor="middle">${step/1000}K</text>`).join('');
  points = validation.map(row => [x(row[0]), y(row[metric])]);
  const trace = points.map(pair => pair.join(',')).join(' ');
  chart.innerHTML = `${grid}${labels}
    <polyline fill="none" points="${trace}" stroke="#df481e" stroke-linejoin="round" stroke-width="1.85"/>
    <line id="cursor" y1="${top}" y2="${bottom}" stroke="#55554c" stroke-dasharray="3 3"/>
    <circle id="point" r="5" stroke="#fffefa" stroke-width="2" fill="#1c1c19"/>`;
  chart.setAttribute('aria-label', metric === 1
    ? 'Validation codec loss declines from 8.0403 to 8.0139 over the recorded interval.'
    : 'Validation stop loss fluctuates between 1.5194 and 2.2836 over the recorded interval.');
  updatePoint();
}
function updatePoint() {
  const i = Number(lossRange.value);
  const [x,y] = points[i];
  const value = validation[i][metric].toFixed(4);
  const step = format(validation[i][0]);
  find('#nll').textContent = value;
  find('#loss-step').textContent = step;
  lossRange.setAttribute('aria-valuetext', `${step} steps, negative log-likelihood ${value}`);
  find('#cursor').setAttribute('x1', x);
  find('#cursor').setAttribute('x2', x);
  find('#point').setAttribute('cx', x);
  find('#point').setAttribute('cy', y);
}
switchButtons('[data-metric]', button => {
  metric = +button.dataset.metric;
  renderChart();
});
lossRange.addEventListener('input', updatePoint);
lossRange.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const bounds = lossRange.getBoundingClientRect();
  lossRange.value = Math.round((e.clientX - bounds.left) / bounds.width * (validation.length - 1));
  updatePoint();
});
renderChart();
new ResizeObserver(renderChart).observe(plot);

// Display precomputed peaks so opening the page does not download the entire archive.
const digit = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const clock = seconds => seconds.toFixed(2);
function drawPeaks(wave, data) {
  const count = Math.min(256, Math.max(12, Math.floor(wave.clientWidth / 4)));
  const peaks = Array.from(data.peaks, c => digit.indexOf(c));
  let bars = '';
  for (let i=0; i<count; i++) {
    const bin = peaks.slice(Math.floor(256*i/count), Math.floor(256*(i+1)/count));
    const h = Math.max(3, Math.max(...bin) * 42/63);
    bars += `<rect x="${4*i}" y="${22-h/2}" width="2.1" height="${h}" rx="1"/>`;
  }
  all('svg',wave).forEach(svg => {
    svg.setAttribute('viewBox', `0 0 ${count*4} 44`);
    svg.innerHTML = bars;
  });
}
const players = new Map();
const audioBase = new URL('audio/', document.currentScript.src);
function installPlayer(box) {
  const audio = find('audio', box);
  const featured = box.classList.contains('featured');
  box.insertAdjacentHTML('beforeend', `
    <button class="play" type="button">${icon('play')}</button>
    <div class="wave">
      <svg aria-hidden="true" preserveAspectRatio="none"></svg>
      <svg aria-hidden="true" preserveAspectRatio="none"></svg>
      <input type="range" min="0" step="0.01" value="0">
    </div>
    <span class="time"><b>0.00</b> / <span></span> s</span>
    ${featured ? `<button class="volume" type="button" aria-label="Mute sample">${icon('volume')}</button>`
      : `<a class="download" download>${icon('download')}</a>`}
  `);
  const play = find('.play', box);
  const wave = find('.wave', box);
  const seek = find('input', wave);
  const download = find('.download', box);
  const volume = find('.volume', box);
  const link = find('.transcript-link',box);
  if (link) box.append(link);
  let data, label, pendingSeek;
  function state() {
    const paused = audio.paused;
    play.innerHTML = icon(paused ? 'play' : 'pause');
    play.setAttribute('aria-label', (paused ? 'Play ' : 'Pause ') + label);
  }
  function progressAt(time) {
    const value = Math.min(time, data.length);
    box.style.setProperty('--played', (100*value/data.length)+'%');
    seek.value = value;
    seek.setAttribute('aria-valuetext', value.toFixed(2) + ' seconds');
    find('.time b', box).textContent = clock(value);
  }
  function setClip(key) {
    audio.pause();
    pendingSeek = null;
    find('.error',box)?.remove();
    data = clips[key];
    label = box.dataset.label + (box.closest('.recording') && key.startsWith('adapt') ? ' at ' + key.split('-')[1] + ' steps' : '');
    box.dataset.clip = key;
    const path = new URL(key + '.wav', audioBase).href;
    if (audio.src !== path) audio.src = path;
    seek.max = data.length;
    seek.setAttribute('aria-label', 'Seek ' + label);
    if (download) {
      download.href = path;
      download.setAttribute('aria-label', 'Download ' + label);
      download.title = 'Download WAV';
    }
    find('.time span', box).textContent = clock(data.length);
    audio.volume = featured ? 1 : 0.72;
    state();
    progressAt(0);
    drawPeaks(wave, data);
  }
  play.addEventListener('click', async () => {
    if (!audio.paused) return audio.pause();
    players.forEach(p => { if (p.audio !== audio) p.audio.pause(); });
    try {
      await audio.play();
    } catch (e) {
      if (e.name !== 'AbortError' && !find('.error',box)) {
        box.insertAdjacentHTML('beforeend', '<span class="error" role="alert">Playback unavailable</span>');
      }
      state();
    }
  });
  volume?.addEventListener('click', () => {
    audio.muted = !audio.muted;
    volume.innerHTML = icon(audio.muted ? 'muted' : 'volume');
    volume.setAttribute('aria-label',audio.muted ? 'Unmute sample' : 'Mute sample');
  });
  audio.addEventListener('play',state);
  audio.addEventListener('pause',state);
  audio.addEventListener('timeupdate', () => {
    if (pendingSeek === null) progressAt(audio.currentTime);
  });
  audio.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== null) {
      audio.currentTime = pendingSeek;
      pendingSeek = null;
    }
  });
  seek.addEventListener('input', () => {
    const time = +seek.value;
    if (audio.readyState >= 1) audio.currentTime = time;
    else {
      if (pendingSeek === null) audio.load();
      pendingSeek = time;
    }
    progressAt(time);
  });
  box.classList.add('enhanced');
  setClip(box.dataset.clip);
  new ResizeObserver(() => drawPeaks(wave, data)).observe(wave);
  players.set(box, {audio,setClip});
}
all('.player').forEach(installPlayer);

// The same step selector drives the two rows of the notebook comparison.
const selector = find('#preview-step');
const previous = find('#prev');
const next = find('#next-step');
const previewSteps = validation.map(row => row[0]).filter(step => step % 500 === 0);
selector.innerHTML = '';
previewSteps.forEach(step => {
  selector.add(new Option(format(step), step));
  for (const kind of [1,2]) {
    const cell = document.createElement('i');
    const clip = clips[`adapt-${step}-${kind}`];
    cell.dataset.step = step;
    cell.classList.toggle('success', clip.stop);
    cell.title = format(step) + (clip.stop ? ' · Stopped' : ' · Hit limit');
    cell.addEventListener('click', () => pickStep(step));
    find('#row-'+kind).append(cell);
  }
});
function pickStep(step) {
  selector.value = step;
  previous.disabled = step === previewSteps[0];
  next.disabled = step === previewSteps.at(-1);
  all('.cells i').forEach(cell => cell.classList.toggle('selected', +cell.dataset.step === step));
  for (const kind of [1,2]) {
    const row = find(kind === 1 ? '#plain-recording' : '#ref-recording');
    const key = `adapt-${step}-${kind}`;
    const data = clips[key];
    players.get(find('.player',row)).setClip(key);
    const status = find('.status',row);
    status.classList.toggle('stopped', data.stop);
    status.textContent = data.stop ? 'Stopped' : 'Hit limit';
    find('q',row).textContent = data.asr || 'No words recognized';
    const tail = data.quiet > 0 && data.quiet >= data.longest;
    find('.quiet',row).textContent = (data.errors === 0 ? 'Exact match' :
      data.errors + (data.errors === 1 ? ' word error' : ' word errors')) +
      ' · ' + data.longest.toFixed(2) + (tail ? ' s of trailing quiet' : ' s longest quiet interval');
  }
}
selector.addEventListener('change', () => pickStep(+selector.value));
previous.addEventListener('click', () => pickStep(+selector.value - 500));
next.addEventListener('click', () => pickStep(+selector.value + 500));
all('[data-jump]').forEach(button => button.addEventListener('click', () => {
  pickStep(+button.dataset.jump);
  selector.focus({preventScroll:true});
  find('.explorer').scrollIntoView({block:'start'});
}));
pickStep(80000);

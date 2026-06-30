'use strict';

/* ===================== STATE ===================== */
const state = {
  step: 1,
  pdfs: [],
  refImages: [],
  detectedColors: null,
  data: { assignatura:'', codi:'', curs:'', titol:'', autor:'', uni:'' },
  design: {
    font: 'serif',
    palette: 'academic',
    margin: 'normal',
    elements: { header:true, def:true, theorem:true, sidebar:true, footer:true },
    notes: ''
  },
  generatedFiles: null
};

const PALETTES = {
  academic: { c1:'#1A2E4C', c2:'#3D5A80', barLight:'#1A2E4C' },
  forest:   { c1:'#1F3A2E', c2:'#3B6D11', barLight:'#1F3A2E' },
  mono:     { c1:'#2C2C2A', c2:'#5F5E5A', barLight:'#2C2C2A' },
  custom:   { c1:'#7F77DD', c2:'#534AB7', barLight:'#534AB7' }
};

/* ===================== HELPERS ===================== */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function toast(msg){
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._tm);
  toast._tm = setTimeout(() => t.classList.remove('show'), 2200);
}

function fmtSize(bytes){
  if(bytes < 1024) return bytes + ' B';
  if(bytes < 1024*1024) return (bytes/1024).toFixed(1) + ' KB';
  return (bytes/1024/1024).toFixed(1) + ' MB';
}

function uid(){ return Math.random().toString(36).slice(2,9); }

/* ===================== NAVIGATION: HOME <-> WIZARD ===================== */
function showHome(){
  $('#screen-home').classList.add('active');
  $('#screen-wizard').classList.remove('active');
  renderProjectList();
}

function showWizard(){
  $('#screen-home').classList.remove('active');
  $('#screen-wizard').classList.add('active');
}

function resetWizardState(){
  state.step = 1;
  state.pdfs = [];
  state.refImages = [];
  state.detectedColors = null;
  state.data = { assignatura:'', codi:'', curs:'', titol:'', autor:'', uni:'' };
  state.design = {
    font:'serif', palette:'academic', margin:'normal',
    elements:{header:true,def:true,theorem:true,sidebar:true,footer:true}, notes:''
  };
  state.generatedFiles = null;

  $('#pdf-list').innerHTML = '';
  $('#ref-preview').innerHTML = '';
  $('#detected-banner').hidden = true;
  $$('#f-assignatura,#f-codi,#f-curs,#f-titol,#f-autor,#f-uni,#f-notes').forEach(el => el.value = '');
  $$('.pill[data-font]').forEach(p => p.classList.toggle('sel', p.dataset.font === 'serif'));
  $$('.palette-opt').forEach(p => p.classList.toggle('sel', p.dataset.palette === 'academic'));
  $$('.pill[data-margin]').forEach(p => p.classList.toggle('sel', p.dataset.margin === 'normal'));
  $$('.toggle-row input').forEach(c => c.checked = true);

  goToStep(1);
}

/* ===================== PROJECT PERSISTENCE (localStorage) ===================== */
function loadProjects(){
  try { return JSON.parse(localStorage.getItem('latexStudioProjects') || '[]'); }
  catch(e){ return []; }
}
function saveProjects(list){
  localStorage.setItem('latexStudioProjects', JSON.stringify(list));
}
function saveCurrentAsProject(){
  const projects = loadProjects();
  const proj = {
    id: uid(),
    title: state.data.titol || state.data.assignatura || 'Projecte sense nom',
    sub: state.data.assignatura || '',
    date: new Date().toISOString(),
    color: PALETTES[state.design.palette].c1
  };
  projects.unshift(proj);
  saveProjects(projects.slice(0,20));
}
function renderProjectList(){
  const list = loadProjects();
  const wrap = $('#project-list');
  if(!list.length){
    wrap.innerHTML = '<div class="project-empty">Encara no tens cap projecte. Comença\'n un de nou!</div>';
    return;
  }
  wrap.innerHTML = list.map(p => `
    <div class="project-item">
      <span class="project-item-dot" style="background:${p.color}"></span>
      <div class="project-item-info">
        <div class="project-item-title">${escapeHtml(p.title)}</div>
        <div class="project-item-sub">${escapeHtml(p.sub)}</div>
      </div>
    </div>
  `).join('');
}
function escapeHtml(s){
  return (s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

/* ===================== STEPPER ===================== */
const STEP_NEXT_LABELS = ['Veure disseny →','Previsualitzar →','Generar LaTeX →','Fet'];
const STEP_TITLES = ['Contingut i dades','Disseny del template','Previsualització','Fitxers generats'];

function goToStep(n){
  state.step = Math.max(1, Math.min(4, n));
  $$('.step-panel').forEach(p => p.classList.toggle('active', Number(p.dataset.panel) === state.step));
  $$('.step-dot').forEach(d => {
    const s = Number(d.dataset.step);
    d.classList.toggle('done', s < state.step);
    d.classList.toggle('active', s === state.step);
  });
  $$('.step-line').forEach(l => l.classList.toggle('done', Number(l.dataset.line) < state.step));
  $$('.step-labels span').forEach(s => s.classList.toggle('active', Number(s.dataset.label) === state.step));

  $('#wizard-title').textContent = STEP_TITLES[state.step-1];
  $('#btn-back').style.visibility = state.step === 1 ? 'hidden' : 'visible';
  $('#btn-next').textContent = STEP_NEXT_LABELS[state.step-1];

  if(state.step === 3) renderPreview();
  if(state.step === 4) runGeneration();

  $('#wizard-body').scrollTop = 0;
}

function nextStep(){
  if(state.step === 1 && !validateStep1()) return;
  if(state.step === 4){ showHome(); return; }
  goToStep(state.step + 1);
}
function prevStep(){ goToStep(state.step - 1); }

function validateStep1(){
  collectFormData();
  if(state.pdfs.length === 0){
    toast('Puja almenys un PDF per continuar');
    return false;
  }
  if(!state.data.assignatura || !state.data.titol){
    toast('Omple almenys l\'assignatura i el títol');
    return false;
  }
  return true;
}

function collectFormData(){
  state.data.assignatura = $('#f-assignatura').value.trim();
  state.data.codi = $('#f-codi').value.trim();
  state.data.curs = $('#f-curs').value.trim();
  state.data.titol = $('#f-titol').value.trim();
  state.data.autor = $('#f-autor').value.trim();
  state.data.uni = $('#f-uni').value.trim();
  state.design.notes = $('#f-notes').value.trim();
}

/* ===================== STEP 1: PDF UPLOAD ===================== */
function renderPdfList(){
  $('#pdf-list').innerHTML = state.pdfs.map(f => `
    <div class="file-row" data-id="${f.id}">
      <div class="file-icon">PDF</div>
      <div class="file-info">
        <div class="file-name">${escapeHtml(f.name)}</div>
        <div class="file-meta">${fmtSize(f.size)}</div>
      </div>
      <div class="file-remove" data-remove-pdf="${f.id}">×</div>
    </div>
  `).join('');
}

$('#input-pdf').addEventListener('change', (e) => {
  Array.from(e.target.files).forEach(file => {
    state.pdfs.push({ id: uid(), name: file.name, size: file.size, file });
  });
  renderPdfList();
  e.target.value = '';
});

$('#pdf-list').addEventListener('click', (e) => {
  const id = e.target.dataset.removePdf;
  if(id){
    state.pdfs = state.pdfs.filter(f => f.id !== id);
    renderPdfList();
  }
});

/* ===================== STEP 2: REFERENCE IMAGE + COLOR EXTRACTION ===================== */
$('#input-ref').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const imgData = ev.target.result;
    const id = uid();
    state.refImages.push({ id, src: imgData });
    renderRefPreview();
    extractColorsFromImage(imgData);
  };
  reader.readAsDataURL(file);
  e.target.value = '';
});

function renderRefPreview(){
  $('#ref-preview').innerHTML = state.refImages.map(r => `
    <div class="ref-thumb" data-id="${r.id}">
      <img src="${r.src}" alt="Referència">
      <div class="file-remove" data-remove-ref="${r.id}">×</div>
    </div>
  `).join('');
}
$('#ref-preview').addEventListener('click', (e) => {
  const id = e.target.dataset.removeRef;
  if(id){
    state.refImages = state.refImages.filter(r => r.id !== id);
    renderRefPreview();
  }
});

function extractColorsFromImage(dataUrl){
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    const w = 80, h = Math.round(80 * (img.height / img.width));
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    const buckets = {};
    for(let i = 0; i < data.length; i += 4){
      const r = data[i], g = data[i+1], b = data[i+2], a = data[i+3];
      if(a < 200) continue;
      const lum = (r*299 + g*587 + b*114) / 1000;
      if(lum > 240 || lum < 8) continue;
      const key = [Math.round(r/24)*24, Math.round(g/24)*24, Math.round(b/24)*24].join(',');
      buckets[key] = (buckets[key] || 0) + 1;
    }
    const sorted = Object.entries(buckets).sort((a,b) => b[1]-a[1]).slice(0,5);
    if(sorted.length === 0) return;

    const colors = sorted.map(([key]) => {
      const [r,g,b] = key.split(',').map(Number);
      return rgbToHex(r,g,b);
    });

    state.detectedColors = colors;
    PALETTES.custom.c1 = colors[0];
    PALETTES.custom.c2 = colors[1] || colors[0];
    PALETTES.custom.barLight = colors[0];

    renderDetectedColors(colors);
    toast('Colors detectats correctament');
  };
  img.src = dataUrl;
}

function rgbToHex(r,g,b){
  return '#' + [r,g,b].map(v => v.toString(16).padStart(2,'0')).join('');
}

function renderDetectedColors(colors){
  $('#swatch-row').innerHTML = colors.map(c => `<span class="swatch" style="background:${c}"></span>`).join('');
  $('#detected-banner').hidden = false;
  const customBtn = document.querySelector('.palette-opt[data-palette="custom"]');
  customBtn.style.setProperty('--c1', colors[0]);
  customBtn.style.setProperty('--c2', colors[1] || colors[0]);
}

/* ===================== STEP 2: DESIGN CONTROLS ===================== */
$('#font-options').addEventListener('click', (e) => {
  const btn = e.target.closest('.pill');
  if(!btn) return;
  $$('#font-options .pill').forEach(p => p.classList.remove('sel'));
  btn.classList.add('sel');
  state.design.font = btn.dataset.font;
});

$('#palette-options').addEventListener('click', (e) => {
  const btn = e.target.closest('.palette-opt');
  if(!btn) return;
  $$('.palette-opt').forEach(p => p.classList.remove('sel'));
  btn.classList.add('sel');
  state.design.palette = btn.dataset.palette;
});

$('#margin-options').addEventListener('click', (e) => {
  const btn = e.target.closest('.pill');
  if(!btn) return;
  $$('#margin-options .pill').forEach(p => p.classList.remove('sel'));
  btn.classList.add('sel');
  state.design.margin = btn.dataset.margin;
});

['header','def','theorem','sidebar','footer'].forEach(key => {
  $('#t-' + key).addEventListener('change', (e) => {
    state.design.elements[key] = e.target.checked;
  });
});

/* ===================== STEP 3: LIVE PREVIEW ===================== */
function renderPreview(){
  collectFormData();
  const p = PALETTES[state.design.palette];
  const fontFamily = state.design.font === 'serif' ? "var(--font-serif)"
    : state.design.font === 'sans' ? "var(--font-sans)" : "var(--font-mono)";

  $('#preview-page').style.fontFamily = fontFamily;
  $('#preview-header').style.background = p.c1;
  $('#preview-header').style.display = state.design.elements.header ? 'flex' : 'none';
  $('#prev-bar').style.background = p.barLight;
  $('#prev-bar').style.display = state.design.elements.sidebar ? 'block' : 'none';

  $('#prev-uni').textContent = (state.data.uni || 'UNIVERSITAT').toUpperCase();
  $('#prev-assignatura').textContent = (state.data.assignatura || 'ASSIGNATURA').toUpperCase();
  $('#prev-titol').textContent = state.data.titol || 'Títol del tema';
  $('#prev-autor').textContent = state.data.autor || 'Autor';

  $('#prev-def-box').style.display = state.design.elements.def ? 'block' : 'none';
  $('#prev-theorem-box').style.display = state.design.elements.theorem ? 'block' : 'none';
  $('#prev-footer').style.display = state.design.elements.footer ? 'flex' : 'none';

  const marginPad = { normal:'14px 14px 10px', wide:'14px 26px 10px', narrow:'14px 6px 10px' }[state.design.margin];
  document.querySelector('.preview-body').style.padding = marginPad;
}

/* ===================== STEP 4: LATEX GENERATION ===================== */
function sanitizeForTex(str){
  return (str || '').replace(/([%&_#{}$])/g, '\\$1');
}

function buildClsFile(){
  const p = PALETTES[state.design.palette];
  const fontPkg = state.design.font === 'serif' ? '\\RequirePackage{mathpazo}'
    : state.design.font === 'sans' ? '\\RequirePackage{cmbright}'
    : '\\RequirePackage{inconsolata}';

  return `% =========================================================
% uab_apunts.cls
% Classe LaTeX generada per LaTeX Studio
% =========================================================
\\NeedsTeXFormat{LaTeX2e}
\\ProvidesClass{uab_apunts}[2026/01/01 LaTeX Studio class]
\\LoadClass[11pt,a4paper]{article}

\\RequirePackage[utf8]{inputenc}
\\RequirePackage[T1]{fontenc}
\\RequirePackage{xcolor}
\\RequirePackage{geometry}
\\RequirePackage{fancyhdr}
\\RequirePackage{titlesec}
\\RequirePackage{tcolorbox}
\\tcbuselibrary{skins,breakable}
${fontPkg}

% ---------- Marges ----------
\\geometry{margin=${state.design.margin === 'wide' ? '3.2cm' : state.design.margin === 'narrow' ? '1.8cm' : '2.5cm'}}

% ---------- Colors del template ----------
\\definecolor{accentprimary}{HTML}{${p.c1.replace('#','')}}
\\definecolor{accentsecondary}{HTML}{${p.c2.replace('#','')}}

${state.design.elements.header ? `% ---------- Capçalera ----------
\\pagestyle{fancy}
\\fancyhf{}
\\renewcommand{\\headrulewidth}{0pt}
\\fancyhead[L]{\\small\\color{accentprimary}\\textbf{\\@assignatura}}
\\fancyhead[R]{\\small\\color{accentprimary}\\@uni}
${state.design.elements.footer ? '\\fancyfoot[C]{\\small\\thepage}' : ''}` : ''}

% ---------- Variables del document ----------
\\newcommand{\\@assignatura}{}
\\newcommand{\\assignatura}[1]{\\renewcommand{\\@assignatura}{#1}}
\\newcommand{\\@uni}{}
\\newcommand{\\uni}[1]{\\renewcommand{\\@uni}{#1}}

${state.design.elements.sidebar ? `% ---------- Capítols amb barra lateral ----------
\\titleformat{\\section}
  {\\normalfont\\Large\\bfseries\\color{accentprimary}}
  {\\rlap{\\color{accentprimary}\\rule{2.5pt}{0.9em}}\\hspace{10pt}\\thesection}
  {10pt}{}` : ''}

${state.design.elements.def ? `% ---------- Caixa de definició ----------
\\newtcolorbox{definicio}[1][]{
  colback=accentsecondary!10, colframe=accentsecondary,
  boxrule=0pt, leftrule=2.5pt, arc=2pt, breakable,
  title={\\footnotesize\\bfseries DEFINICIÓ},
  fonttitle=\\sffamily, #1
}` : ''}

${state.design.elements.theorem ? `% ---------- Caixa de teorema ----------
\\newtcolorbox{teorema}[1][]{
  colback=green!8, colframe=green!45!black,
  boxrule=0pt, leftrule=2.5pt, arc=2pt, breakable,
  title={\\footnotesize\\bfseries TEOREMA},
  fonttitle=\\sffamily, #1
}` : ''}

\\endinput
`;
}

function buildStyFile(){
  return `% =========================================================
% custom_style.sty
% Estils addicionals i macros generades per LaTeX Studio
% =========================================================
\\NeedsTeXFormat{LaTeX2e}
\\ProvidesPackage{custom_style}[2026/01/01 LaTeX Studio custom style]

\\RequirePackage{amsmath}
\\RequirePackage{amssymb}
\\RequirePackage{graphicx}
\\RequirePackage{hyperref}
\\hypersetup{
  colorlinks=true,
  linkcolor=accentprimary,
  citecolor=accentprimary,
  urlcolor=accentprimary
}

% Espaiat de paràgrafs
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{6pt}

\\endinput
`;
}

function buildTexFile(){
  const d = state.data;
  return `% =========================================================
% ${sanitizeForTex(d.titol) || 'document'}.tex
% Generat amb LaTeX Studio
% =========================================================
\\documentclass{uab_apunts}
\\usepackage{custom_style}

\\assignatura{${sanitizeForTex(d.assignatura)}}
\\uni{${sanitizeForTex(d.uni)}}

\\title{${sanitizeForTex(d.titol)}}
\\author{${sanitizeForTex(d.autor)}}
\\date{${sanitizeForTex(d.curs)}}

\\begin{document}

\\section{${sanitizeForTex(d.titol) || 'Introducció'}}

% Contingut extret automàticament del PDF original.
% Substitueix aquest text pel teu contingut.

${state.design.elements.def ? `\\begin{definicio}
  Escriu aquí la definició corresponent.
\\end{definicio}

` : ''}${state.design.elements.theorem ? `\\begin{teorema}
  Enunciat del teorema.
\\end{teorema}

` : ''}Text del desenvolupament del tema...

\\end{document}
`;
}

function highlightTex(code){
  return escapeHtml(code)
    .replace(/(%.*)/g, '<span class="cm">$1</span>')
    .replace(/(\\[a-zA-Z]+)/g, '<span class="kw">$1</span>')
    .replace(/\{([a-zA-Z0-9_\- ]+)\}/g, '{<span class="en">$1</span>}');
}

function runGeneration(){
  const baseName = (state.data.titol || 'document')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'') || 'document';

  const files = {
    [`${baseName}.tex`]: buildTexFile(),
    'uab_apunts.cls': buildClsFile(),
    'custom_style.sty': buildStyFile()
  };
  state.generatedFiles = files;
  saveCurrentAsProject();
  renderOutputFiles(files);
}

function renderOutputFiles(files){
  const extClass = { tex:'ext-tex', cls:'ext-cls', sty:'ext-sty' };
  $('#output-files').innerHTML = Object.entries(files).map(([name, content]) => {
    const ext = name.split('.').pop();
    return `<div class="out-file">
      <span class="out-ext ${extClass[ext]}">.${ext}</span>
      <span class="out-name">${escapeHtml(name)}</span>
      <span class="out-size">${fmtSize(new Blob([content]).size)}</span>
    </div>`;
  }).join('');

  const select = $('#code-file-select');
  select.innerHTML = Object.keys(files).map(n => `<option value="${n}">${n}</option>`).join('');
  showCode(Object.keys(files)[0]);
}

function showCode(filename){
  const code = state.generatedFiles[filename];
  $('#code-block').innerHTML = highlightTex(code);
}

$('#code-file-select').addEventListener('change', (e) => showCode(e.target.value));

$('#btn-copy-code').addEventListener('click', async () => {
  const filename = $('#code-file-select').value;
  const code = state.generatedFiles[filename];
  try {
    await navigator.clipboard.writeText(code);
    toast('Codi copiat al porta-retalls');
  } catch(e){
    toast('No s\'ha pogut copiar automàticament');
  }
});

$('#btn-download-zip').addEventListener('click', async () => {
  if(!state.generatedFiles) return;
  const zip = new JSZip();
  Object.entries(state.generatedFiles).forEach(([name, content]) => zip.file(name, content));
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (state.data.titol || 'latex_studio_export').replace(/[^a-z0-9_\-]+/gi,'_') + '.zip';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Descàrrega iniciada');
});

/* ===================== EVENT WIRING ===================== */
$('#btn-new-project').addEventListener('click', () => {
  resetWizardState();
  showWizard();
});
$('#btn-exit-wizard').addEventListener('click', () => {
  if(confirm('Vols sortir? Es perdrà el progrés no desat.')) showHome();
});
$('#btn-save-draft').addEventListener('click', () => {
  collectFormData();
  saveCurrentAsProject();
  toast('Esborrany desat');
});
$('#btn-next').addEventListener('click', nextStep);
$('#btn-back').addEventListener('click', prevStep);

/* ===================== INIT ===================== */
function init(){
  renderProjectList();
  if('serviceWorker' in navigator){
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('service-worker.js').catch(() => {});
    });
  }
}
init();

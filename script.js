const FILE = 'data/accidentes_limpio.csv';
const monthNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const monthShort = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const dayOrder = ['lunes','martes','miércoles','miercoles','jueves','viernes','sábado','sabado','domingo'];

// === Márgenes globales para ejes ===
const TOP = 20, RIGHT = 20, BOTTOM = 90, LEFT = 60;

const state = { entidad: '__ALL__', mes: '__ALL__', soloUrbana: false, buscaTipo: '' };
const $ = sel => document.querySelector(sel);
const tooltip = $('#tooltip');

let RAW = [];
d3.csv(FILE).then(rows => {
  RAW = rows.map(r => normalizeRow(r));
  initControls(RAW);
  renderAll();
});

function normalizeRow(r){
  const fecha = r.FECHA ? parseDate(r.FECHA) : null;
  const Fallecidos = +safeNum(r.Fallecidos);
  const Heridos    = +safeNum(r.Heridos);
  const Hechos     = 1;
  return {
    ENTIDAD: r.ENTIDAD ?? r.NOM_ENTIDAD ?? 'Sin entidad',
    MES: normMes(r.MES, r.MES_NOMBRE, fecha),
    MES_NOMBRE: r.MES_NOMBRE || (fecha ? monthNames[fecha.getMonth()] : ''),
    FECHA: fecha,
    DIASEMANA: (r.DIASEMANA || '').toLowerCase(),
    HORA: +safeNum(r.ID_HORA || r.HORA),
    TIPACCID: (r.TIPACCID || '').trim() || 'Sin dato',
    URBANA: r.URBANA || '',
    SUBURBANA: r.SUBURBANA || '',
    Fallecidos, Heridos, Hechos
  };
}
function safeNum(v){ return v==null || v==='' ? 0 : v; }
function parseDate(v){
  if(typeof v === 'string' && v.includes('/')){
    const [d,m,y] = v.split('/').map(x=>+x);
    return new Date(y, m-1, d);
  }
  const d = new Date(v);
  return isNaN(d) ? null : d;
}
function normMes(mesNum, mesNom, fecha){
  if(mesNum) { const n = +mesNum; if(n>=1 && n<=12) return n; }
  if(mesNom){
    const idx = monthNames.map(s => s.toLowerCase()).indexOf(mesNom.toLowerCase());
    if(idx>=0) return idx+1;
  }
  return fecha ? (fecha.getMonth()+1) : null;
}

function initControls(data){
  const entidades = Array.from(new Set(data.map(d => d.ENTIDAD))).sort(d3.ascending);
  const selEnt = $('#selEntidad');
  entidades.forEach(e => { const o = document.createElement('option'); o.value = e; o.textContent = e; selEnt.appendChild(o); });
  selEnt.addEventListener('change', () => { state.entidad = selEnt.value; renderAll(); });

  const mesesPresentes = Array.from(new Set(data.map(d => d.MES).filter(Boolean))).sort((a,b)=>a-b);
  const selMes = $('#selMes');
  mesesPresentes.forEach(m => { const o = document.createElement('option'); o.value = String(m); o.textContent = monthNames[m-1] || m; selMes.appendChild(o); });
  selMes.addEventListener('change', () => { state.mes = selMes.value; renderAll(); });

  const chkU = $('#chkSoloUrbana');
  chkU.addEventListener('change', () => { state.soloUrbana = chkU.checked; renderAll(); });

  const txt = $('#txtBuscaTipo');
  txt.addEventListener('input', () => { state.buscaTipo = txt.value.trim().toLowerCase(); renderAll(); });
}

function applyFilters(data){
  return data.filter(d => {
    if(state.entidad !== '__ALL__' && d.ENTIDAD !== state.entidad) return false;
    if(state.mes !== '__ALL__' && String(d.MES) !== state.mes) return false;
    if(state.soloUrbana && !(d.URBANA || '').toLowerCase().includes('accidente')) return false;
    if(state.buscaTipo && !d.TIPACCID.toLowerCase().includes(state.buscaTipo)) return false;
    return true;
  });
}

function renderAll(){
  const data = applyFilters(RAW);
  const hechos = d3.sum(data, d=>d.Hechos);
  const falle  = d3.sum(data, d=>d.Fallecidos);
  const herid  = d3.sum(data, d=>d.Heridos);
  $('#kpiHechos').textContent = formatInt(hechos);
  $('#kpiFallecidos').textContent = formatInt(falle);
  $('#kpiHeridos').textContent = formatInt(herid);
  renderEntidad(data); renderMes(data); renderTipo(data); renderHeat(data);
}
function formatInt(x){ return d3.format(',')(x||0); }

// === util: wrap para ticks de escala de bandas ===
// === util: wrap para ticks de escala de bandas (respeta x original del eje) ===
function wrapTicks(selection, width, extraLeft = 0){
  selection.each(function () {
    const text = d3.select(this);
    const baseX = +text.attr('x') || 0;   // conserva la x impuesta por el eje (negativa en axisLeft)
    const words = text.text().split(/\s+/).reverse();
    let word, line = [], lineNumber = 0;
    let tspan = text.text(null).append('tspan').attr('x', baseX - extraLeft).attr('y', 0);
    const lineHeight = 1.1; // em
    while ((word = words.pop())) {
      line.push(word);
      tspan.text(line.join(' '));
      if (tspan.node().getComputedTextLength() > width) {
        line.pop();
        tspan.text(line.join(' '));
        line = [word];
        tspan = text.append('tspan')
          .attr('x', baseX - extraLeft)
          .attr('y', `${++lineNumber * lineHeight}em`)
          .text(word);
      }
    }
  });
}

function renderEntidad(data){
  const elSel = '#chartEntidad';
  const cont = d3.select(elSel).style('overflow-x','auto').style('overflow-y','hidden');
  cont.selectAll('*').remove();

  const contW = cont.node().clientWidth;
  const contH = cont.node().clientHeight;

  // márgenes
  const TOP = 20, LEFT = 60, RIGHT = 20;
  const bottomSpace = 140;     // más espacio para etiquetas rotadas

  // === TODAS las entidades, ordenadas ===
  const agg = d3.rollups(data, v => d3.sum(v,d=>d.Hechos), d => d.ENTIDAD)
                .sort((a,b)=>d3.descending(a[1], b[1]));

  // ancho mínimo por barra para que quepa etiqueta rotada
  const minBarPx = 90; // <-- si quieres menos scroll bájalo a 70, si quieres más holgura sube a 110
  const innerWNeeded = Math.max(contW - LEFT - RIGHT, agg.length * minBarPx);
  const svgW = LEFT + RIGHT + innerWNeeded;
  const svgH = contH;

  const svg = cont.append('svg')
    .attr('width', svgW)
    .attr('height', svgH)
    .style('overflow', 'visible');

  const x = d3.scaleBand()
    .domain(agg.map(d=>d[0]))
    .range([LEFT, svgW - RIGHT])
    .padding(0.15);

  const y = d3.scaleLinear()
    .domain([0, d3.max(agg,d=>d[1]) || 1])
    .nice()
    .range([svgH - bottomSpace, TOP]);

  // === Ejes (mostramos TODOS los ticks, con rotación y nombre completo)
  svg.append('g')
    .attr('class','x-axis axis')
    .attr('transform', `translate(0, ${svgH - bottomSpace})`)
    .call(d3.axisBottom(x).tickSizeOuter(0))
    .selectAll('text')
      .attr('text-anchor','end')
      .attr('transform','rotate(-45)')
      .attr('dx','-0.5em')
      .attr('dy','0.9em')
      .each(function(d){ d3.select(this).append('title').text(d); }); // tooltip

  svg.append('g')
    .attr('class','y-axis axis')
    .attr('transform', `translate(${LEFT},0)`)
    .call(d3.axisLeft(y).ticks(6));

  // barras
  svg.selectAll('.bar')
    .data(agg)
    .enter().append('rect')
      .attr('class','bar')
      .attr('x', d => x(d[0]))
      .attr('width', x.bandwidth())
      .attr('y', d => y(d[1]))
      .attr('height', d => y(0) - y(d[1]))
      .on('mousemove', (ev,d) => showTip(ev, `${d[0]}<br><b>${formatInt(d[1])}</b> hechos`))
      .on('mouseleave', hideTip)
      .on('click', (_,d) => { state.entidad = d[0]; $('#selEntidad').value = d[0]; renderAll(); })
      .append('title').text(d => d[0]); // nombre completo sobre la barra
}



function renderMes(data){
  const el = '#chartMes'; d3.select(el).selectAll('*').remove();
  const w = d3.select(el).node().clientWidth, h = d3.select(el).node().clientHeight;
  const svg = d3.select(el).append('svg').attr('width',w).attr('height',h).style('overflow','visible');

  const agg = d3.rollups(data, v=>d3.sum(v,d=>d.Hechos), d=>d.MES)
                .filter(d=>d[0]!=null).sort((a,b)=>a[0]-b[0]);

  const x = d3.scalePoint().domain(agg.map(d=>d[0])).range([LEFT, w-RIGHT]);
  const y = d3.scaleLinear().domain([0, d3.max(agg,d=>d[1])||1]).nice().range([h-60, TOP]); // un poco más de margen

  const line = d3.line().x(d=>x(d[0])).y(d=>y(d[1]));

  // Ejes (mes corto para no cortar)
  svg.append('g')
     .attr('class','x-axis axis')
     .attr('transform',`translate(0,${h-60})`)
     .call(d3.axisBottom(x).tickFormat(m => monthShort[m-1]));

  svg.append('g')
     .attr('class','y-axis axis')
     .attr('transform',`translate(${LEFT},0)`)
     .call(d3.axisLeft(y).ticks(6));

  svg.append('path').datum(agg).attr('class','line').attr('d',line);
  svg.selectAll('.dot').data(agg).enter().append('circle').attr('class','dot').attr('r',3.5)
     .attr('cx',d=>x(d[0])).attr('cy',d=>y(d[1]))
     .on('mousemove',(ev,d)=>showTip(ev,`${monthNames[d[0]-1]}<br><b>${formatInt(d[1])}</b> hechos`))
     .on('mouseleave',hideTip)
     .on('click',(_,d)=>{ state.mes=String(d[0]); $('#selMes').value=String(d[0]); renderAll(); });
}

function renderTipo(data){
  const el = '#chartTipo'; d3.select(el).selectAll('*').remove();
  const w = d3.select(el).node().clientWidth, h = d3.select(el).node().clientHeight;
  const svg = d3.select(el).append('svg').attr('width',w).attr('height',h).style('overflow','visible');

  const LEFT_TIPO = 260;     // ↑ antes 230 — más margen para que no se recorte
  const MAX_LABEL_W = 200;   // ancho máximo para hacer wrap
  const EXTRA_LEFT = 14;     // ← mueve las etiquetas más a la izquierda

  const agg = d3.rollups(
                  data,
                  v=>d3.sum(v,d=>d.Hechos),
                  d=> (d.TIPACCID.trim() || 'Sin dato')
                )
                .sort((a,b)=>d3.descending(a[1],b[1]))
                .slice(0,15)
                .reverse();

  const y = d3.scaleBand().domain(agg.map(d=>d[0])).range([h-30,TOP]).padding(0.15);
  const x = d3.scaleLinear().domain([0, d3.max(agg,d=>d[1])||1]).nice().range([LEFT_TIPO, w-RIGHT]);

  // Ejes
  const yAxis = svg.append('g')
      .attr('class','y-axis axis')
      .attr('transform',`translate(${LEFT_TIPO},0)`)
      .call(d3.axisLeft(y).tickSizeOuter(0));  // (si quieres, puedes añadir .tickPadding(6))

  svg.append('g')
      .attr('class','x-axis axis')
      .attr('transform',`translate(0,${h-30})`)
      .call(d3.axisBottom(x).ticks(6));

  // Envolver y desplazar etiquetas hacia la izquierda
  yAxis.selectAll('.tick text')
      .call(wrapTicks, MAX_LABEL_W, EXTRA_LEFT);

  // Barras
  svg.selectAll('.bar').data(agg).enter().append('rect').attr('class','bar')
     .attr('x',LEFT_TIPO).attr('y',d=>y(d[0]))
     .attr('height',y.bandwidth()).attr('width',d=>x(d[1]) - LEFT_TIPO)
     .on('mousemove',(ev,d)=>showTip(ev,`${d[0]}<br><b>${formatInt(d[1])}</b> hechos`))
     .on('mouseleave',hideTip);
}



function renderHeat(data){
  // Reutilizamos #chartHeat pero ahora mostramos Hechos por Día (barras horizontales)
  const el = '#chartHeat';
  d3.select(el).selectAll('*').remove();

  const w = d3.select(el).node().clientWidth;
  const h = d3.select(el).node().clientHeight;
  const svg = d3.select(el).append('svg')
    .attr('width', w)
    .attr('height', h)
    .style('overflow', 'visible');

  const TOPm = 20, LEFTm = 140, RIGHTm = 20, BOTTOMm = 30;

  // normaliza nombres de día (acentos)
  const fixDay = d => {
    const t = (d.DIASEMANA || '').toLowerCase();
    if (t === 'miercoles') return 'miércoles';
    if (t === 'sabado')    return 'sábado';
    return t;
  };

  // orden canónico de la semana
  const order = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];

  // agregación por día
  let agg = Array.from(
    d3.rollup(
      data,
      v => d3.sum(v, d => d.Hechos),
      d => fixDay(d)
    ),
    ([day, val]) => ({ day, val })
  )
  // deja solo días válidos en orden
  .filter(d => order.includes(d.day))
  .sort((a,b) => order.indexOf(a.day) - order.indexOf(b.day));

  // fallback si no hay datos (evita escala vacía)
  if (agg.length === 0) {
    agg = order.map(day => ({ day, val: 0 }));
  }

  const y = d3.scaleBand()
    .domain(agg.map(d => d.day))
    .range([h - BOTTOMm, TOPm])
    .padding(0.15);

  const x = d3.scaleLinear()
    .domain([0, d3.max(agg, d => d.val) || 1])
    .nice()
    .range([LEFTm, w - RIGHTm]);

  // ejes
  svg.append('g')
    .attr('class', 'y-axis axis')
    .attr('transform', `translate(${LEFTm},0)`)
    .call(d3.axisLeft(y));

  svg.append('g')
    .attr('class', 'x-axis axis')
    .attr('transform', `translate(0,${h - BOTTOMm})`)
    .call(d3.axisBottom(x).ticks(6));

  // barras
  svg.selectAll('.bar')
    .data(agg)
    .enter()
    .append('rect')
      .attr('class', 'bar')
      .attr('x', LEFTm)
      .attr('y', d => y(d.day))
      .attr('height', y.bandwidth())
      .attr('width', d => x(d.val) - LEFTm)
      .on('mousemove', (ev, d) => showTip(ev, `${capitalize(d.day)}<br><b>${formatInt(d.val)}</b> hechos`))
      .on('mouseleave', hideTip);
}


function showTip(ev, html){
  tooltip.innerHTML = html;
  tooltip.style.left = (ev.clientX)+'px';
  tooltip.style.top = (ev.clientY)+'px';
  tooltip.style.opacity = 1;
  tooltip.setAttribute('aria-hidden','false');
}
function hideTip(){
  tooltip.style.opacity = 0;
  tooltip.setAttribute('aria-hidden','true');
}
function capitalize(s){ return s ? s.charAt(0).toUpperCase()+s.slice(1) : s; }
function pad2(n){ return n<10 ? '0'+n : ''+n; }

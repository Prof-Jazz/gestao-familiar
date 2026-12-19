import { useMemo, useState, useEffect } from 'preact/hooks';
import { html, Icone, CatIcone, Tom, SeletorMes, Vazio, Sel, Campo, opcoesContas, opcoesCartoes, opcoesPessoas, opcoesCategorias, Autoria } from './comp.js';
import { useStore, abrirForm, abrirPagarFatura, restaurarDaLixeira, apagarDefinitivo, confirmar, toast, nomeUsuario } from '../data/store.js';
import { ItemLanc } from './item.js';
import * as C from '../lib/calc.js';
import { brl, dataBR, primeiroDia, ultimoDia, dataHoraBR, MESES_NOMES, hoje, nomeMesCap } from '../lib/fmt.js';
import { exportarCSV, exportarXLSX } from '../lib/exportar.js';

export const dataLista = (l) => (l.status === 'previsto' ? C.dataPrevista(l) : C.dataConsumo(l));
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const rotDia = (iso) => `${DIAS[new Date(iso + 'T12:00:00Z').getUTCDay()]}, ${+iso.slice(8, 10)} de ${MESES_NOMES[+iso.slice(5, 7) - 1]}`;

/** Filtros iniciais podem vir pela rota: #/lancamentos/categoria_id=xxx&base=consumo */
function filtrosDaRota(arg) {
  const p = new URLSearchParams(arg || '');
  return Object.fromEntries([...p.entries()].filter(([k]) => k !== 'ini' && k !== 'fim' && k !== 'visao'));
}

export function Lancamentos({ arg }) {
  const { D, mes } = useStore();
  const [aba, setAba] = useState('lista');
  const [visao, setVisao] = useState(() => new URLSearchParams(arg || '').get('visao') || 'todos'); // todos | receitas | despesas | apagar | areceber
  const [f, setF] = useState(() => filtrosDaRota(arg));
  const [periodo, setPeriodo] = useState(() => { const p = new URLSearchParams(arg || ''); return p.get('ini') ? { ini: p.get('ini'), fim: p.get('fim') } : null; });
  const [ordem, setOrdem] = useState('data_desc');
  const [mostrarFiltros, setMostrarFiltros] = useState(Object.keys(filtrosDaRota(arg)).length > 0);
  useEffect(() => { setF(filtrosDaRota(arg)); const v = new URLSearchParams(arg || '').get('visao'); if (v) setVisao(v); const p = new URLSearchParams(arg || ''); if (p.get('ini')) setPeriodo({ ini: p.get('ini'), fim: p.get('fim') }); }, [arg]);
  const set = (p) => setF((x) => { const n = { ...x, ...p }; for (const k in n) if (!n[k]) delete n[k]; return n; });
  const ini = periodo?.ini || primeiroDia(mes), fim = periodo?.fim || ultimoDia(mes);

  const lista = useMemo(() => {
    const filtrosCalc = { ...f }; delete filtrosCalc.base;
    let arr = C.vivos(D).filter((l) => { const d = dataLista(l); return d <= fim && (d >= ini || (l.status === 'previsto' && !periodo)) && C.passaFiltro(l, filtrosCalc, D); });
    const [campo, dir] = ordem.split('_'); const s = dir === 'asc' ? 1 : -1;
    arr.sort((a, b) => campo === 'valor' ? s * (a.valor_centavos - b.valor_centavos) : campo === 'desc' ? a.descricao.localeCompare(b.descricao, 'pt-BR')
      : s * (dataLista(a).localeCompare(dataLista(b)) || String(a.criado_em).localeCompare(String(b.criado_em))));
    return arr;
  }, [D, f, ini, fim, ordem, periodo]);
  const H = hoje();
  const doMes = (l) => dataLista(l) >= ini;
  const cartaoPendente = (l) => l.cartao_id && (l.tipo === 'despesa' || l.tipo === 'reembolso') && l.status !== 'previsto' && !C.faturaQuitada(D, l);
  const realizados = useMemo(() => lista.filter((l) => l.status !== 'previsto' && doMes(l) && !cartaoPendente(l)), [lista]);
  // faturas de cartão ainda não pagas que vencem até o fim do período
  const faturasAbertas = useMemo(() => C.faturasEmAberto(D, H, fim).filter((x) => !f.cartao_id || x.cartao.id === f.cartao_id), [D, fim, f.cartao_id]);
  const aPagar = useMemo(() => lista.filter((l) => l.status === 'previsto' && l.tipo === 'despesa').sort((a, b) => dataLista(a).localeCompare(dataLista(b))), [lista]);
  const aReceber = useMemo(() => lista.filter((l) => l.status === 'previsto' && l.tipo === 'receita').sort((a, b) => dataLista(a).localeCompare(dataLista(b))), [lista]);
  const visivel = visao === 'apagar' ? aPagar : visao === 'areceber' ? aReceber
    : visao === 'receitas' ? realizados.filter((l) => l.tipo === 'receita') : visao === 'despesas' ? realizados.filter((l) => l.tipo === 'despesa' || l.tipo === 'reembolso') : realizados;
  const soma = (arr) => arr.reduce((t, l) => t + l.valor_centavos, 0);
  const tot = useMemo(() => {
    let rec = 0, desp = 0;
    for (const l of realizados) {
      if (l.status === 'cancelado' || l.ajuste_inicial) continue;
      if (l.tipo === 'receita') rec += l.valor_centavos;
      else if (l.tipo === 'despesa') desp += l.valor_centavos;
      else if (l.tipo === 'reembolso') desp -= l.valor_centavos;
    }
    return { rec, desp };
  }, [realizados]);
  const [limpando, setLimpando] = useState(false);
  async function limparTudo() {
    const n = lixeira.length;
    if (!n || !(await confirmar('Limpar toda a lixeira?', `${n} lançamento(s) serão apagados para sempre e não poderão ser restaurados (o histórico de auditoria é mantido).`, { ok: 'Apagar tudo', perigo: true }))) return;
    setLimpando(true); let ok = 0, erro = null;
    for (const l of lixeira) { try { await apagarDefinitivo(l); ok++; } catch (e) { erro = e; } }
    setLimpando(false);
    toast(erro ? `${ok} apagado(s); alguns não puderam ser apagados: ${erro.message}` : `Lixeira limpa: ${ok} lançamento(s) apagado(s).`, erro ? 'erro' : 'ok');
  }
  const lixeira = useMemo(() => D.lancamentos.filter((l) => l.excluido_em).sort((a, b) => b.excluido_em.localeCompare(a.excluido_em)), [D]);
  const subs = f.categoria_id ? D.categorias.filter((c) => c.parent_id === f.categoria_id).map((c) => ({ v: c.id, r: c.nome })) : [];
  const nFiltros = Object.keys(f).length;

  const grupos = [];
  if (ordem.startsWith('data')) for (const l of visivel) { const d = dataLista(l); const g = grupos.at(-1); if (g?.d === d) g.ls.push(l); else grupos.push({ d, ls: [l] }); }

  return html`
  <div class="topo"><div><h2>Lançamentos</h2><div class="sub">Receitas, despesas e transferências da família</div></div><span class="esp"></span>
    ${!periodo && html`<${SeletorMes} />`}
    <button class="btn" onClick=${() => abrirForm({ tipo: 'despesa' })}><${Icone} n="plus" /> Novo</button></div>

  <div class="btn-grupo" style="margin-bottom:14px"><button class=${aba === 'lista' ? 'on' : ''} onClick=${() => setAba('lista')}>Lista</button>
    <button class=${aba === 'lixeira' ? 'on' : ''} onClick=${() => setAba('lixeira')}><${Icone} n="trash-2" /> Lixeira (${lixeira.length})</button></div>

  ${aba === 'lista' ? html`
  <div class="card" style="margin-bottom:14px">
    <div class="filtros">
      <div class="busca"><${Icone} n="search" /><input class="inp" type="search" placeholder="Pesquisar descrição, estabelecimento, etiqueta…" value=${f.busca || ''} onInput=${(e) => set({ busca: e.target.value })} aria-label="Pesquisar" /></div>
      <${Campo} rot="Ordenar"><${Sel} valor=${ordem} onChange=${setOrdem} opcoes=${[{ v: 'data_desc', r: 'Mais recentes' }, { v: 'data_asc', r: 'Mais antigos' }, { v: 'valor_desc', r: 'Maior valor' }, { v: 'valor_asc', r: 'Menor valor' }, { v: 'desc_asc', r: 'Descrição (A–Z)' }]} /></${Campo}>
      <button class="btn sec" onClick=${() => setMostrarFiltros(!mostrarFiltros)}><${Icone} n="filter" /> Filtros${nFiltros - (f.busca ? 1 : 0) > 0 ? ` (${nFiltros - (f.busca ? 1 : 0)})` : ''}</button>
    </div>
    ${mostrarFiltros && html`<div class="filtros" style="margin-top:12px">
      <${Campo} rot="Período"><${Sel} valor=${periodo ? 'livre' : 'mes'} onChange=${(v) => setPeriodo(v === 'livre' ? { ini, fim } : null)} opcoes=${[{ v: 'mes', r: 'Mês selecionado' }, { v: 'livre', r: 'Intervalo de datas' }]} /></${Campo}>
      ${periodo && html`<${Campo} rot="De"><input class="inp" type="date" value=${periodo.ini} onInput=${(e) => setPeriodo({ ...periodo, ini: e.target.value })} /></${Campo}>
        <${Campo} rot="Até"><input class="inp" type="date" value=${periodo.fim} onInput=${(e) => setPeriodo({ ...periodo, fim: e.target.value })} /></${Campo}>`}
      <${Campo} rot="Tipo"><${Sel} valor=${f.tipo} onChange=${(v) => set({ tipo: v })} vazio="Todos" opcoes=${[{ v: 'despesa', r: 'Despesas' }, { v: 'receita', r: 'Receitas' }, { v: 'transferencia', r: 'Transferências' }, { v: 'pagamento_fatura', r: 'Pagamentos de fatura' }, { v: 'reembolso', r: 'Reembolsos/estornos' }]} /></${Campo}>
      <${Campo} rot="Categoria"><${Sel} valor=${f.categoria_id} onChange=${(v) => set({ categoria_id: v, subcategoria_id: null })} vazio="Todas" opcoes=${[{ grupo: 'Despesas', itens: opcoesCategorias(D, 'despesa', { arquivadas: true }).map((o) => ({ v: o.v, r: o.r })) }, { grupo: 'Receitas', itens: opcoesCategorias(D, 'receita', { arquivadas: true }).map((o) => ({ v: o.v, r: o.r })) }]} /></${Campo}>
      ${subs.length > 0 && html`<${Campo} rot="Subcategoria"><${Sel} valor=${f.subcategoria_id} onChange=${(v) => set({ subcategoria_id: v })} vazio="Todas" opcoes=${subs} /></${Campo}>`}
      <${Campo} rot="Conta"><${Sel} valor=${f.conta_id} onChange=${(v) => set({ conta_id: v })} vazio="Todas" opcoes=${opcoesContas(D, { incluirArquivadas: true })} /></${Campo}>
      <${Campo} rot="Cartão"><${Sel} valor=${f.cartao_id} onChange=${(v) => set({ cartao_id: v })} vazio="Todos" opcoes=${D.cartoes.map((c) => ({ v: c.id, r: c.nome }))} /></${Campo}>
      <${Campo} rot="Situação"><${Sel} valor=${f.status} onChange=${(v) => set({ status: v })} vazio="Todas" opcoes=${[{ v: 'efetivado', r: 'Pago/recebido' }, { v: 'previsto', r: 'Previsto' }, { v: 'cancelado', r: 'Cancelado' }]} /></${Campo}>
      <${Campo} rot="Lançado por"><${Sel} valor=${f.criado_por} onChange=${(v) => set({ criado_por: v })} vazio="Qualquer pessoa" opcoes=${D.perfis.map((p) => ({ v: p.id, r: p.nome }))} /></${Campo}>
      <${Campo} rot="Quem pagou/recebeu"><${Sel} valor=${f.pagador_id} onChange=${(v) => set({ pagador_id: v })} vazio="Qualquer pessoa" opcoes=${opcoesPessoas(D)} /></${Campo}>
      <${Campo} rot="Projeto"><${Sel} valor=${f.projeto_id} onChange=${(v) => set({ projeto_id: v })} vazio="Todos" opcoes=${D.projetos.map((p) => ({ v: p.id, r: p.nome }))} /></${Campo}>
      <button class="btn fantasma" onClick=${() => { setF({}); setPeriodo(null); }}><${Icone} n="x" /> Limpar</button>
    </div>`}
  </div>

  <div class="card">
    <div class="resumo-abas">
      ${[['todos', 'Tudo', String(realizados.length), 'zero', 'list', 'lançamentos'], ['receitas', 'Receitas', brl(tot.rec), 'pos', 'trending-up', 'recebidas'], ['despesas', 'Despesas', brl(tot.desp), 'neg', 'trending-down', 'pagas'],
        ['apagar', 'A pagar', brl(soma(aPagar) + faturasAbertas.reduce((t, x) => t + x.devido, 0)), 'atn', 'calendar-clock', `${aPagar.length + faturasAbertas.length} contas`],
        ...(aReceber.length ? [['areceber', 'A receber', brl(soma(aReceber)), 'pri', 'hand-coins', `${aReceber.length} receitas`]] : [])]
        .map(([v, rot, val, cor, ic, extra]) => html`<button type="button" class=${'ra-card ' + cor + (visao === v ? ' sel' : '')} aria-pressed=${visao === v} onClick=${() => setVisao(v)}>
          <span class="ra-rot"><${Icone} n=${ic} /> ${rot}</span><b class="ra-val num">${val}</b>${extra ? html`<span class="ra-extra">${extra}</span>` : ''}</button>`)}
    </div>
    <div class="resumo-rodape">
      ${(visao === 'todos' || visao === 'receitas' || visao === 'despesas') ? html`<span class="ra-saldo">Saldo do mês <${Tom} v=${tot.rec - tot.desp} /></span>` : html`<span></span>`}
      <div class="ra-export">
        <button class="btn sec peq" onClick=${() => exportarCSV(D, visivel) || toast('Nada para exportar.', 'erro')}><${Icone} n="download" /> CSV</button>
        <button class="btn sec peq" onClick=${() => exportarXLSX(D, visivel) || toast('Nada para exportar.', 'erro')}><${Icone} n="file-spreadsheet" /> Excel</button>
      </div>
    </div>
    <div style="font-size:12px;color:var(--txt3);margin-bottom:6px">${visao === 'apagar' ? 'Contas ainda não pagas até o fim do mês, inclusive as atrasadas. Toque numa conta para marcar como paga.'
      : visao === 'areceber' ? 'Receitas ainda não recebidas até o fim do mês.'
      : 'Só o que já foi pago ou recebido. Contas futuras e faturas de cartão ainda não pagas ficam em “A pagar”.'}</div>
    ${visao === 'apagar' && faturasAbertas.length > 0 && html`<div class="dia-grupo"><span>Faturas de cartão</span></div><div class="lista">${faturasAbertas.map((x) => html`<div class="item">
      <span class="cb" style=${`background:${x.cartao.cor}22;color:${x.cartao.cor}`}><${Icone} n=${x.cartao.icone || 'credit-card'} /></span>
      <div class="meio"><div class="t1">Fatura ${x.cartao.nome} — ${nomeMesCap(x.fatura.slice(0, 7))}</div><div class="t2">Vence ${dataBR(x.vencimento)}${x.vencimento < H ? ' · atrasada' : x.status === 'aberta' ? ' · ainda aberta' : ''} · inclui parcelamentos, juros e compras no cartão</div></div>
      <div class="dir" style="display:flex;gap:8px;align-items:center"><b class="num">${brl(x.devido)}</b><button class="btn verde peq" onClick=${() => abrirPagarFatura({ cartaoId: x.cartao.id, fatura: x.fatura })}><${Icone} n="check" /> Pagar fatura</button></div></div>`)}</div>`}
    ${visivel.length === 0 && !(visao === 'apagar' && faturasAbertas.length) ? html`<${Vazio} icone=${visao === 'apagar' ? 'check' : 'search'} titulo=${visao === 'apagar' ? 'Nenhuma conta a pagar' : 'Nenhum lançamento encontrado'} texto=${nFiltros ? 'Ajuste ou limpe os filtros para ver mais resultados.' : 'Não há lançamentos neste período.'} />`
      : grupos.length ? grupos.map((g) => html`<div class="dia-grupo"><span>${rotDia(g.d)}${visao === 'apagar' && g.d < H ? ' · atrasada' : ''}</span></div><div class="lista">${g.ls.map((l) => html`<${ItemLanc} key=${l.id} l=${l} D=${D} semData />`)}</div>`)
      : html`<div class="lista">${visivel.map((l) => html`<${ItemLanc} key=${l.id} l=${l} D=${D} />`)}</div>`}
  </div>` : html`
  <div class="card"><h3><${Icone} n="trash-2" /> Lixeira
    ${lixeira.length > 0 && html`<button class="btn perigo peq acao" disabled=${limpando} onClick=${limparTudo}><${Icone} n="trash-2" /> ${limpando ? 'Limpando…' : `Limpar tudo (${lixeira.length})`}</button>`}</h3><div class="card-sub">Itens na lixeira não entram em saldos, gráficos nem relatórios. Restaure ou apague de vez.</div>
    ${lixeira.length === 0 ? html`<${Vazio} icone="trash-2" titulo="Lixeira vazia" />` : html`<div class="lista">${lixeira.map((l) => html`<div class="item">
      <${CatIcone} cat=${D.mapa.categorias[l.categoria_id]} />
      <div class="meio"><div class="t1">${l.descricao} · ${brl(l.valor_centavos)}</div><div class="t2">${dataBR(l.data_ocorrencia)} · Excluído por ${nomeUsuario(l.excluido_por)} em ${dataHoraBR(l.excluido_em)}</div></div>
      <div class="dir" style="display:flex;gap:6px">
        <button class="btn sec peq" onClick=${async () => { try { await restaurarDaLixeira(l); toast('Lançamento restaurado.'); } catch (e) { toast(e.message, 'erro'); } }}><${Icone} n="archive-restore" /> Restaurar</button>
        <button class="btn fantasma peq" style="color:var(--neg)" onClick=${async () => { if (await confirmar('Apagar definitivamente?', `“${l.descricao}” será apagado para sempre (o histórico de auditoria é mantido).`, { ok: 'Apagar de vez', perigo: true })) { try { await apagarDefinitivo(l); toast('Apagado definitivamente.'); } catch (e) { toast(e.message, 'erro'); } } }}><${Icone} n="trash-2" /></button>
      </div></div>`)}</div>`}
  </div>`}`;
}

// Detalhe dos cartões do Painel: ao clicar num número, mostra de onde ele vem.
import { useState } from 'preact/hooks';
import { html, Icone, CatIcone, Tom, Modal } from './comp.js';
import { ItemLanc } from './item.js';
import { abrirPagarFatura } from '../data/store.js';
import * as C from '../lib/calc.js';
import { brl, primeiroDia, ultimoDia, dataBR, nomeMes, addDias, pct } from '../lib/fmt.js';

const TITULOS = {
  saldo: ['Saldo disponível hoje', 'wallet'],
  receitas: ['Receitas recebidas', 'arrow-down-left'],
  despesas: ['Despesas pagas', 'arrow-up-right'],
  resultado: ['Resultado do mês', 'scale'],
  projecao: ['Saldo projetado no fim do mês', 'trending-up'],
};

export function DetalheKpi({ qual, D, mes, H, k, onClose, trocar }) {
  const [titulo, ic] = TITULOS[qual];
  const corpo = qual === 'saldo' ? html`<${DetSaldo} D=${D} H=${H} k=${k} />`
    : qual === 'receitas' ? html`<${DetFluxo} D=${D} mes=${mes} H=${H} tipo="receitas" />`
    : qual === 'despesas' ? html`<${DetFluxo} D=${D} mes=${mes} H=${H} tipo="despesas" />`
    : qual === 'resultado' ? html`<${DetResultado} D=${D} mes=${mes} H=${H} k=${k} trocar=${trocar} />`
    : html`<${DetProjecao} D=${D} mes=${mes} H=${H} k=${k} />`;
  return html`<${Modal} titulo=${`${titulo} · ${nomeMes(mes)}`} larg="larga" onClose=${onClose}
    icone=${html`<span class="det-ic"><${Icone} n=${ic} /></span>`}>${corpo}</${Modal}>`;
}

/** Linha "conta" de uma equação: rótulo à esquerda, valor à direita. */
function Linha({ rot, v, sinal = '', forte, sub, onClick }) {
  const cor = sinal === '+' ? 'var(--pos)' : sinal === '−' ? 'var(--neg)' : '';
  return html`<div class=${'eq-l' + (forte ? ' forte' : '') + (onClick ? ' click' : '')} onClick=${onClick} role=${onClick ? 'button' : undefined}>
    <span>${rot}${sub && html`<small>${sub}</small>`}</span>
    <b class="num" style=${cor ? `color:${cor}` : ''}>${sinal ? sinal + ' ' : ''}${typeof v === 'number' ? brl(Math.abs(v)) : v}</b></div>`;
}

/** Grupo recolhível (categoria, conta...) com os lançamentos dentro. */
function Grupo({ cor, icone, rot, v, qtd, p, children, aberto: ini = false, sinal }) {
  const [aberto, setAberto] = useState(ini);
  return html`<div class="det-grupo">
    <button class="det-cab" onClick=${() => setAberto(!aberto)} aria-expanded=${aberto}>
      <${CatIcone} cor=${cor} icone=${icone} />
      <span class="det-nome">${rot}${qtd != null && html`<small>${qtd} lançamento(s)${p != null ? ` · ${pct(p)}` : ''}</small>`}</span>
      <b class="num">${sinal || ''}${brl(Math.abs(v))}</b>
      <span class=${'det-seta' + (aberto ? ' on' : '')}><${Icone} n="chevron-down" /></span>
    </button>
    ${p != null && html`<div class="det-barra"><span style=${`width:${Math.min(100, p)}%;background:${cor}`}></span></div>`}
    ${aberto && html`<div class="det-itens">${children}</div>`}
  </div>`;
}

function itensOrdenados(itens) { return itens.slice().sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor); }

// ------------------------------------------------------------------ saldo de hoje
function DetSaldo({ D, H, k }) {
  const ant = addDias(H, -30);
  const contas = D.contas.map((c) => ({ c, hoje: C.saldoConta(D, c, H), antes: C.saldoConta(D, c, ant) }))
    .filter((x) => x.hoje || x.antes).sort((a, b) => b.hoje - a.hoje);
  const totAntes = contas.reduce((s, x) => s + x.antes, 0);
  const movHoje = C.vivos(D).filter((l) => l.status === 'efetivado' && l.data_efetiva === H && (l.conta_id || l.conta_destino_id) && !(l.cartao_id && l.tipo !== 'pagamento_fatura'));
  return html`
    <p class="det-expl">É a soma do saldo de cada conta hoje (${dataBR(H)}), considerando só o que já foi pago ou recebido. Faturas de cartão só tiram dinheiro da conta quando são pagas.</p>
    <div class="eq">
      ${contas.map((x) => html`<${Linha} rot=${x.c.nome} v=${x.hoje < 0 ? html`<${Tom} v=${x.hoje} sinal=${false} />` : x.hoje}
        sub=${`há 30 dias: ${brl(x.antes)}${x.hoje !== x.antes ? ` · ${x.hoje > x.antes ? '+' : '−'}${brl(Math.abs(x.hoje - x.antes))}` : ''}`} />`)}
      <${Linha} rot="Saldo disponível hoje" v=${html`<${Tom} v=${k.saldoHoje} sinal=${false} />`} forte />
    </div>
    <p class="det-expl">Há 30 dias (${dataBR(ant)}) a soma era ${brl(totAntes)} — ${k.saldoHoje >= totAntes ? 'subiu' : 'caiu'} ${brl(Math.abs(k.saldoHoje - totAntes))}.</p>
    ${movHoje.length > 0 && html`<h4 class="det-h">Movimentos de hoje</h4><div class="lista">${movHoje.map((l) => html`<${ItemLanc} l=${l} D=${D} compacto semData />`)}</div>`}`;
}

// ------------------------------------------------------------------ receitas / despesas
function DetFluxo({ D, mes, H, tipo }) {
  const ini = primeiroDia(mes), fim = ultimoDia(mes);
  const itens = C.itensBase(D, 'caixa', ini, fim);
  const rec = tipo === 'receitas';
  const fn = rec ? C.valorReceita : C.valorDespesa;
  const g = C.agrupar(D, itens, 'categoria', fn);
  const grupos = C.rankingValor(g.grupos);
  const porConta = new Map();
  for (const it of itens) { const v = fn(it); if (!v) continue; const n = D.mapa.contas[it.l.conta_id]?.nome || 'Sem conta'; porConta.set(n, (porConta.get(n) || 0) + v); }
  const temFatura = !rec && grupos.some((x) => x.chave === '__fatura');
  return html`
    <p class="det-expl">${rec
      ? `Tudo o que entrou nas suas contas em ${nomeMes(mes)}, já recebido. Transferências entre as suas próprias contas não entram, porque não são dinheiro novo.`
      : `Tudo o que saiu das suas contas em ${nomeMes(mes)}, já pago. Transferências entre as suas próprias contas não entram.${temFatura ? ' Compras no cartão aparecem aqui quando a fatura é paga, dentro de "Pagamento de faturas de cartão".' : ''}`}</p>
    <div class="eq">
      <${Linha} rot=${rec ? 'Total recebido no mês' : 'Total pago no mês'} v=${g.total} sinal=${rec ? '+' : '−'} forte sub=${`${grupos.reduce((s, x) => s + x.qtd, 0)} lançamento(s) · ${[...porConta].sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n}: ${brl(v)}`).join(' · ')}`} />
    </div>
    <h4 class="det-h">Por categoria <small>clique para ver os lançamentos</small></h4>
    ${grupos.length ? grupos.map((x, i) => html`<${Grupo} cor=${x.cor} icone=${x.icone} rot=${x.rotulo} v=${x.valor} qtd=${x.qtd} p=${x.pct} aberto=${grupos.length === 1 && i === 0}>
      ${itensOrdenados(x.itens).map((it) => html`<${ItemLanc} l=${it.l} D=${D} compacto />`)}</${Grupo}>`)
      : html`<p class="det-expl">Nada ${rec ? 'recebido' : 'pago'} neste mês ainda.</p>`}`;
}

// ------------------------------------------------------------------ resultado
function DetResultado({ D, mes, k, trocar }) {
  const ini = primeiroDia(mes), fim = ultimoDia(mes);
  const itens = C.itensBase(D, 'caixa', ini, fim);
  const topR = C.rankingValor(C.agrupar(D, itens, 'categoria', C.valorReceita).grupos).slice(0, 4);
  const topD = C.rankingValor(C.agrupar(D, itens, 'categoria', C.valorDespesa).grupos).slice(0, 4);
  const r = k.caixa;
  return html`
    <p class="det-expl">É a diferença entre o que entrou e o que saiu das suas contas em ${nomeMes(mes)}. ${r.resultado >= 0 ? 'Positivo: entrou mais do que saiu.' : 'Negativo: saiu mais do que entrou.'}</p>
    <div class="eq">
      <${Linha} rot="Receitas recebidas" v=${r.receitas} sinal="+" onClick=${() => trocar('receitas')} sub="ver detalhes ›" />
      <${Linha} rot="Despesas pagas" v=${r.despesas} sinal="−" onClick=${() => trocar('despesas')} sub="ver detalhes ›" />
      <${Linha} rot="Resultado do mês" v=${html`<${Tom} v=${r.resultado} />`} forte />
    </div>
    <div class="det-2col">
      <div><h4 class="det-h">Maiores entradas</h4>${topR.map((x) => html`<${Linha} rot=${x.rotulo} v=${x.valor} sinal="+" />`)}</div>
      <div><h4 class="det-h">Maiores saídas</h4>${topD.map((x) => html`<${Linha} rot=${x.rotulo} v=${x.valor} sinal="−" />`)}</div>
    </div>`;
}

// ------------------------------------------------------------------ projeção
function DetProjecao({ D, mes, H, k }) {
  const fim = ultimoDia(mes);
  if (k.proj.realizado) return html`<p class="det-expl">${nomeMes(mes)} já terminou: este é o saldo real de todas as contas em ${dataBR(fim)}.</p>
    <div class="eq"><${Linha} rot=${`Saldo em ${dataBR(fim)}`} v=${html`<${Tom} v=${k.proj.valor} sinal=${false} />`} forte /></div>`;
  const prev = C.previstos(D, { fim }).filter((l) => l.tipo === 'receita' || l.tipo === 'despesa').sort((a, b) => C.dataPrevista(a).localeCompare(C.dataPrevista(b)));
  const rec = prev.filter((l) => l.tipo === 'receita'), desp = prev.filter((l) => l.tipo === 'despesa');
  const fats = C.faturasEmAberto(D, H, fim);
  const sR = rec.reduce((s, l) => s + l.valor_centavos, 0), sD = desp.reduce((s, l) => s + l.valor_centavos, 0), sF = fats.reduce((s, f) => s + f.devido, 0);
  const atras = (l) => C.dataPrevista(l) < H;
  return html`
    <p class="det-expl">Parte do saldo de hoje e aplica tudo o que ainda está previsto até ${dataBR(fim)}: receitas a receber, contas a pagar e faturas de cartão que vencem até o fim do mês. Contas já vencidas e não pagas também entram, porque ainda vão sair.</p>
    <div class="eq">
      <${Linha} rot="Saldo disponível hoje" v=${html`<${Tom} v=${k.saldoHoje} sinal=${false} />`} />
      <${Linha} rot="Receitas a receber até o fim do mês" v=${sR} sinal="+" sub=${`${rec.length} prevista(s)`} />
      <${Linha} rot="Contas a pagar até o fim do mês" v=${sD} sinal="−" sub=${`${desp.length} conta(s)${desp.some(atras) ? `, ${desp.filter(atras).length} vencida(s)` : ''}`} />
      <${Linha} rot="Faturas de cartão que vencem no mês" v=${sF} sinal="−" sub=${`${fats.length} fatura(s)`} />
      <${Linha} rot="Saldo projetado" v=${html`<${Tom} v=${k.proj.valor} sinal=${false} />`} forte />
    </div>
    ${rec.length > 0 && html`<${Grupo} cor="#12855A" icone="arrow-down-left" rot="Receitas a receber" v=${sR} qtd=${rec.length} sinal="+">
      ${rec.map((l) => html`<${ItemLanc} l=${l} D=${D} compacto />`)}</${Grupo}>`}
    ${desp.length > 0 && html`<${Grupo} cor="#B7791F" icone="clock" rot="Contas a pagar" v=${sD} qtd=${desp.length} sinal="−" aberto>
      ${desp.map((l) => html`<${ItemLanc} l=${l} D=${D} compacto />`)}</${Grupo}>`}
    ${fats.length > 0 && html`<${Grupo} cor="#7C3AED" icone="credit-card" rot="Faturas de cartão" v=${sF} qtd=${fats.length} sinal="−" aberto>
      ${fats.map((f) => html`<div class="item click" role="button" tabIndex="0" onClick=${() => abrirPagarFatura({ cartaoId: f.cartao.id, fatura: f.fatura })}>
        <${CatIcone} cor="#5B21B6" icone=${f.cartao.icone || 'credit-card'} />
        <div class="meio"><div class="t1">Fatura ${f.cartao.nome}</div><div class="t2">Vence ${dataBR(f.vencimento)} · ${f.status === 'aberta' ? 'aberta' : 'fechada'}</div></div>
        <div class="dir"><div class="num" style="font-weight:800">−${brl(f.devido)}</div></div></div>`)}</${Grupo}>`}`;
}

// ------------------------------------------------------------------ Análises: janelas dos cards do topo
const TIT_AN = {
  receitas: ['Receitas', 'arrow-down-left'], despesas: ['Gastos', 'arrow-up-right'],
  resultado: ['Quanto sobrou', 'scale'], cartoes: ['Limite dos cartões', 'credit-card'],
};
/** Janela aberta pelos cards das Análises (mesmo período e filtros da tela). */
export function DetalheAnalise({ qual, D, itens, ini, fim, H, onClose, trocar, extra }) {
  const [titulo, ic] = TIT_AN[qual];
  const per = `${dataBR(ini)} a ${dataBR(fim)}`;
  const corpo = qual === 'cartoes' ? html`<${DetCartoes} D=${D} H=${H} />`
    : qual === 'resultado' ? html`<${DetSobra} itens=${itens} trocar=${trocar} />`
    : html`<${DetLista} D=${D} itens=${itens} tipo=${qual} />`;
  return html`<${Modal} titulo=${qual === 'cartoes' ? titulo : `${titulo} · ${per}`} larg="larga" onClose=${onClose}
    icone=${html`<span class="det-ic"><${Icone} n=${ic} /></span>`}>${corpo}${extra || ''}</${Modal}>`;
}

function DetLista({ D, itens, tipo }) {
  const rec = tipo === 'receitas';
  const fn = rec ? C.valorReceita : C.valorDespesa;
  const meus = itensOrdenados(itens.filter((it) => fn(it) > 0));
  const total = meus.reduce((s, it) => s + fn(it), 0);
  const grupos = C.rankingValor(C.agrupar(D, meus, 'categoria', fn).grupos);
  const [verTodos, setVerTodos] = useState(false);
  const lista = verTodos ? meus : meus.slice(0, 12);
  if (!meus.length) return html`<p class="det-expl">Nada no período.</p>`;
  return html`
    <div class="eq"><${Linha} rot=${rec ? 'Total recebido' : 'Total gasto'} sub=${meus.length + ' lançamento(s)'} v=${total} sinal=${rec ? '+' : '−'} forte /></div>
    <h4 class="det-h">${rec ? 'Receitas mais recentes' : 'Gastos mais recentes'}</h4>
    <div class="lista">${lista.map((it) => html`<${ItemLanc} key=${it.l.id} l=${it.l} D=${D} compacto />`)}</div>
    ${meus.length > 12 && html`<button class="btn fantasma peq" style="margin-top:6px" onClick=${() => setVerTodos(!verTodos)}>${verTodos ? 'Mostrar menos' : `Ver todos (${meus.length})`}</button>`}
    <h4 class="det-h">Por categoria</h4>
    ${grupos.map((g) => html`<${Grupo} cor=${g.cor} icone=${g.icone} rot=${g.rotulo} v=${g.valor} qtd=${g.qtd} p=${g.pct}>
      <div class="lista">${itensOrdenados(g.itens).map((it) => html`<${ItemLanc} key=${it.l.id} l=${it.l} D=${D} compacto />`)}</div></${Grupo}>`)}`;
}

function DetSobra({ itens, trocar }) {
  const rec = itens.reduce((s, it) => s + C.valorReceita(it), 0);
  const desp = itens.reduce((s, it) => s + C.valorDespesa(it), 0);
  const res = rec - desp;
  return html`
    <p class="det-expl">É o que entrou menos o que saiu no período. Toque numa linha para ver os lançamentos.</p>
    <div class="eq">
      <${Linha} rot="Receitas" v=${rec} sinal="+" onClick=${() => trocar('receitas')} />
      <${Linha} rot="Gastos" v=${desp} sinal="−" onClick=${() => trocar('despesas')} />
      <${Linha} rot=${res >= 0 ? 'Sobrou' : 'Faltou'} v=${html`<${Tom} v=${res} />`} forte />
    </div>
    <p class="det-expl">${rec ? `De cada R$ 100 que entraram, ${res >= 0 ? `sobraram R$ ${Math.round((res / rec) * 100)}` : `faltaram R$ ${Math.round((-res / rec) * 100)}`}. Referência: guardar pelo menos 10% a 20%.` : ''}</p>`;
}

function DetCartoes({ D, H }) {
  const cartoes = D.cartoes.filter((c) => !c.arquivado);
  const [sel, setSel] = useState(cartoes[0]?.id);
  const [fsel, setF] = useState(null);
  const c = cartoes.find((x) => x.id === sel) || cartoes[0];
  if (!c) return html`<p class="det-expl">Nenhum cartão cadastrado.</p>`;
  const lim = C.limiteCartao(D, c, H);
  const faturas = C.faturasDoCartao(D, c, H);
  const atual = C.faturaAtual(c, H);
  const fid = fsel || (faturas.find((f) => f.status === 'vencida' || f.status === 'fechada')?.fatura) || (faturas.find((f) => f.fatura >= atual && f.aberto > 0)?.fatura) || atual;
  const f = faturas.find((x) => x.fatura === fid) || faturas[0];
  return html`
    ${cartoes.length > 1 && html`<div class="det-abas">${cartoes.map((x) => html`<button class=${x.id === c.id ? 'on' : ''} onClick=${() => { setSel(x.id); setF(null); }}>${x.nome}</button>`)}</div>`}
    <div class="eq">
      <${Linha} rot="Limite" v=${lim.limite} />
      <${Linha} rot="Comprometido" sub="faturas em aberto e parcelas futuras" v=${lim.comprometido} sinal="−" />
      <${Linha} rot="Disponível" v=${html`<${Tom} v=${lim.disponivel} sinal=${false} />`} forte />
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:14px 0 8px">
      <select class="inp" style="max-width:240px" value=${fid} onChange=${(e) => setF(e.target.value)} aria-label="Escolher fatura">
        ${faturas.map((x) => html`<option value=${x.fatura}>Fatura ${nomeMes(x.fatura.slice(0, 7))}${x.fatura === atual ? ' (atual)' : ''}</option>`)}</select>
      ${f && f.aberto > 0 && html`<button class="btn verde peq" onClick=${() => abrirPagarFatura({ cartaoId: c.id, fatura: f.fatura })}><${Icone} n="check" /> Pagar fatura</button>`}
    </div>
    ${f && html`<p class="det-expl">Fecha ${dataBR(f.fechamento)} · vence ${dataBR(f.vencimento)} · compras ${brl(f.compras)} · pago ${brl(f.pagamentos)} · <b>em aberto ${brl(Math.max(0, f.aberto))}</b></p>
      ${f.itens.length ? html`<div class="lista">${f.itens.slice().sort((a, b) => b.data_ocorrencia.localeCompare(a.data_ocorrencia)).map((l) => html`<${ItemLanc} key=${l.id} l=${l} D=${D} compacto />`)}</div>` : html`<p class="det-expl">Nenhuma compra nesta fatura.</p>`}`}`;
}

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

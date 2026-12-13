// "Minha foto": envia, troca ou remove a foto que aparece na bolinha do usuário.
import { useState } from 'preact/hooks';
import { html, Icone, Modal, Avatar, corPessoa } from './comp.js';
import { useStore, atualizar, toast } from '../data/store.js';

/** Recorta a imagem no centro, em quadrado, e reduz para 320 px (fica leve para guardar). */
async function prepararFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url; });
    const lado = Math.min(img.width, img.height), T = 320;
    const cv = document.createElement('canvas'); cv.width = T; cv.height = T;
    cv.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, T, T);
    let dado = cv.toDataURL('image/webp', 0.85);
    if (!dado.startsWith('data:image/webp')) dado = cv.toDataURL('image/jpeg', 0.85);
    return dado;
  } finally { URL.revokeObjectURL(url); }
}

export function FotoPerfil({ onClose }) {
  const { D, perfil } = useStore();
  const pessoa = D.pessoas.find((p) => p.perfil_id === perfil?.id);
  const [ocup, setOcup] = useState(false);
  const [erro, setErro] = useState('');

  async function salvar(foto) {
    if (!pessoa) return;
    setOcup(true); setErro('');
    try { await atualizar('pessoas', pessoa.id, { foto }, pessoa.versao); toast(foto ? 'Foto atualizada.' : 'Foto removida.'); }
    catch (e) { setErro(e.message || 'Não foi possível salvar a foto.'); }
    finally { setOcup(false); }
  }
  async function enviar(e) {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    if (!f.type.startsWith('image/')) return setErro('Escolha um arquivo de imagem.');
    try { await salvar(await prepararFoto(f)); } catch { setErro('Não consegui ler essa imagem. Tente outra foto.'); }
  }

  return html`<${Modal} titulo="Minha foto" larg="estreita" onClose=${onClose}>
    ${!pessoa ? html`<p style="color:var(--txt2)">Seu login ainda não está ligado a uma pessoa da família. Em Configurações › Pessoas, vincule seu nome ao login e volte aqui.</p>` : html`
    <div class="foto-perfil">
      <${Avatar} nome=${perfil?.nome} cor=${corPessoa(D, perfil?.id)} foto=${pessoa.foto} grande />
      <p>Essa foto aparece na bolinha com o seu nome, no menu e no topo da tela. A imagem é recortada em quadrado, pelo centro.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
        <label class=${'btn' + (ocup ? ' desab' : '')} style="cursor:pointer"><${Icone} n="camera" /> ${pessoa.foto ? 'Trocar foto' : 'Escolher foto'}
          <input type="file" accept="image/*" style="display:none" onChange=${enviar} disabled=${ocup} /></label>
        ${pessoa.foto && html`<button class="btn sec" onClick=${() => salvar(null)} disabled=${ocup}><${Icone} n="trash-2" /> Remover foto</button>`}
      </div>
      ${ocup && html`<small style="color:var(--txt3)">Salvando…</small>`}
      ${erro && html`<small style="color:var(--neg)">${erro}</small>`}
    </div>`}
  </${Modal}>`;
}

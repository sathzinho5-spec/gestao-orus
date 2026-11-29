// ---------------------------------------------------------------
// CSRF: token da sessao injetado em toda requisicao mutante
// ---------------------------------------------------------------
let CSRF_TOKEN = "";
const _fetchNativo = window.fetch.bind(window);
window.fetch = function (url, opcoes = {}) {
  const metodo = (opcoes.method || "GET").toUpperCase();
  if (CSRF_TOKEN && metodo !== "GET" && metodo !== "HEAD" && metodo !== "OPTIONS") {
    opcoes.headers = { ...(opcoes.headers || {}), "X-CSRF-Token": CSRF_TOKEN };
  }
  return _fetchNativo(url, opcoes);
};

const estado = {
  negocios: [],
  transacoes: [],
  funcionarios: [],
  veiculos: [],
  reunioes: [],
  investimentos: [],
  contatos: [],
  vinculos: [],
  resumo: null,
  buscaNegocios: "",
  buscaTransacoes: "",
  buscaFuncionarios: "",
  buscaVeiculos: "",
  buscaReunioes: "",
  buscaInvestimentos: "",
  buscaContatos: "",
  filtroRelacao: "",
  buscaOperacoes: "",
  nichos: [],
  estrategias: [],
  buscaEstrategias: "",
  cripto: [],
  rigs: [],
  canais: [],
  filtroEstNicho: "",
};

const fmtMoeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const fmtPct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

const TIPOS_LABEL = { digital: "Digital", fisico: "Físico" };

async function api(url, opcoes = {}) {
  const { corpo, ...resto } = opcoes;
  const resp = await fetch(url, {
    ...resto,
    headers: corpo ? { "Content-Type": "application/json" } : {},
    body: corpo,
  });
  if (resp.status === 401) {
    window.location.href = "/login.html";
    throw new Error("Não autenticado");
  }
  const json = await resp.json();
  if (!resp.ok && json.erro) throw new Error(json.erro);
  return { status: resp.status, json };
}

// Endpoints paginados devolvem { items, total, page, per_page }
function itens(json) {
  if (Array.isArray(json)) return json;
  return json && Array.isArray(json.items) ? json.items : [];
}

function mostrarToast(texto, erro = false) {
  const toast = document.getElementById("toast");
  toast.textContent = texto;
  toast.className = "toast" + (erro ? " erro" : "");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add("oculto"), 3000);
}

function mostrarCarregando(bool) {
  document.getElementById("overlay-carregando").classList.toggle("oculto", !bool);
}

function confirmar(mensagem, titulo = "Confirmar") {
  return new Promise((resolve) => {
    const modal = document.getElementById("modal-confirmar");
    const btnOk = document.getElementById("confirmar-ok");
    const btnCancelar = document.getElementById("confirmar-cancelar");
    const btnFechar = modal.querySelector(".modal-fechar");
    document.getElementById("confirmar-titulo").textContent = titulo;
    document.getElementById("confirmar-mensagem").textContent = mensagem;
    modal.classList.remove("oculto");

    const limpar = () => {
      modal.classList.add("oculto");
      btnOk.removeEventListener("click", okHandler);
      btnCancelar.removeEventListener("click", cancelarHandler);
      btnFechar.removeEventListener("click", fecharHandler);
      modal.removeEventListener("click", backdropHandler);
    };
    const okHandler = () => { limpar(); resolve(true); };
    const cancelarHandler = () => { limpar(); resolve(false); };
    const fecharHandler = () => { limpar(); resolve(false); };
    const backdropHandler = (e) => { if (e.target === modal) { limpar(); resolve(false); } };

    btnOk.addEventListener("click", okHandler);
    btnCancelar.addEventListener("click", cancelarHandler);
    btnFechar.addEventListener("click", fecharHandler);
    modal.addEventListener("click", backdropHandler);
  });
}

function hoje() {
  return new Date().toISOString().split("T")[0];
}

function aplicarTema(tema) {
  document.documentElement.dataset.tema = tema === "escuro" ? "escuro" : "claro";
  const chk = document.getElementById("chk-tema-escuro");
  if (chk) chk.checked = tema === "escuro";
}

const temaSalvo = localStorage.getItem("gestor_tema") || "claro";
aplicarTema(temaSalvo);

document.getElementById("chk-tema-escuro").addEventListener("change", (e) => {
  const tema = e.target.checked ? "escuro" : "claro";
  aplicarTema(tema);
  localStorage.setItem("gestor_tema", tema);
  mostrarToast(tema === "escuro" ? "Tema escuro ativado." : "Tema claro ativado.");
});

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("ativa"));
    document.querySelectorAll(".aba").forEach((a) => a.classList.remove("ativa"));
    btn.classList.add("ativa");
    document.getElementById("aba-" + btn.dataset.aba).classList.add("ativa");
  });
});

document.querySelectorAll("[data-fechar]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById(btn.dataset.fechar).classList.add("oculto");
  });
});

document.querySelectorAll(".modal-backdrop").forEach((modal) => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.add("oculto");
  });
});

async function iniciar() {
  const { json: sessao } = await api("/api/me");
  if (!sessao.autenticado) {
    window.location.href = "/login.html";
    return;
  }
  CSRF_TOKEN = sessao.csrf_token || "";
  document.getElementById("usuario-nome").textContent = sessao.nome;
  document.getElementById("usuario-user").textContent = "@" + sessao.username;
  document.getElementById("avatar-nome").textContent = sessao.nome.charAt(0).toUpperCase();
  document.title = "Gestão Orus — " + sessao.nome;

  try {
    await api("/api/motor/executar", { method: "POST" });
  } catch (e) {
 
  }

  await carregarTudo();
}

async function carregarTudo() {
  mostrarCarregando(true);
  try {
    await Promise.all([carregarNegocios(), carregarFinanceiro(), carregarFuncionarios(), carregarVeiculos(), carregarReunioes(), carregarInvestimentos(), carregarContatos(), carregarVinculos(), carregarNichos(), carregarEstrategias(), carregarCripto(), carregarRigs(), carregarCanais()]);
    await carregarTransacoes();
    preencherFiltros();
    renderizarTransacoes();
    renderizarOperacoes();
    renderizarMetasDashboard();
    verificarLembretes();
    carregarIaConfig();
  } finally {
    mostrarCarregando(false);
  }
}

async function carregarNegocios() {
  const { json } = await api("/api/negocios");
  estado.negocios = itens(json);
  renderizarNegocios();
}

function renderizarResumoNegocios() {
  const ativos = estado.negocios.filter((n) => n.status !== "inativo");
  const invest = estado.negocios.reduce((s, n) => s + Number(n.investimento_inicial || 0), 0);
  const receitas = estado.negocios.reduce((s, n) => s + Number(n.total_receitas || 0), 0);
  const despesas = estado.negocios.reduce((s, n) => s + Number(n.total_despesas || 0), 0);
  const lucro = receitas - despesas;

  document.getElementById("neg-total").textContent = estado.negocios.length;
  document.getElementById("neg-total-ativos").textContent = `${ativos.length} ativo(s)`;
  document.getElementById("neg-investimento").textContent = fmtMoeda.format(invest);
  document.getElementById("neg-receitas").textContent = fmtMoeda.format(receitas);
  document.getElementById("neg-despesas").textContent = fmtMoeda.format(despesas);
  const elLucro = document.getElementById("neg-lucro");
  elLucro.textContent = fmtMoeda.format(lucro);
  elLucro.className = "cartao-valor " + (lucro >= 0 ? "valor-positivo" : "valor-negativo");
}

function receitasDoMesPorNegocio() {
  const mesAtual = hoje().slice(0, 7);
  const mapa = {};
  estado.transacoes.forEach((t) => {
    if (t.tipo === "receita" && t.data && t.data.startsWith(mesAtual) && t.negocio_id) {
      mapa[t.negocio_id] = (mapa[t.negocio_id] || 0) + Number(t.valor || 0);
    }
  });
  return mapa;
}

function htmlBarraMeta(receitaMes, meta) {
  const pct = Math.min(100, (receitaMes / meta) * 100);
  const bateu = receitaMes >= meta;
  return `
    <div class="negocio-meta">
      <div class="rotulo">
        <span class="${bateu ? "meta-batida" : ""}">Meta mensal${bateu ? " · batida!" : ""}</span>
        <span>${fmtMoeda.format(receitaMes)} / ${fmtMoeda.format(meta)}</span>
      </div>
      <div class="barra-trilho">
        <div class="barra-preenchida ${bateu ? "receita" : ""}" style="width:${pct}%"></div>
      </div>
    </div>`;
}

function renderizarNegocios() {
  const container = document.getElementById("lista-negocios");
  const vazio = document.getElementById("vazio-negocios");
  container.innerHTML = "";

  const termo = (estado.buscaNegocios || "").toLowerCase();
  const lista = termo
    ? estado.negocios.filter((n) => (n.nome + " " + (n.segmento || "")).toLowerCase().includes(termo))
    : estado.negocios;
  vazio.classList.toggle("oculto", lista.length > 0);
  renderizarResumoNegocios();

  lista.forEach((n) => {
    const resultado = n.total_receitas - n.total_despesas;
    const margem = n.total_receitas > 0 ? (resultado / n.total_receitas) * 100 : 0;
    const ativo = n.status !== "inativo";
    const metaMensal = Number(n.meta_mensal || 0);
    const receitasMes = receitasDoMesPorNegocio();

    const card = document.createElement("div");
    card.className = "cartao-negocio tipo-" + n.tipo + (ativo ? "" : " inativo");
    card.innerHTML = `
      <div class="negocio-topo">
        <span class="negocio-status ${ativo ? "ativo" : "inativo"}">${ativo ? "Ativo" : "Inativo"}</span>
        <span class="negocio-qtd-transacoes">${n.qtd_transacoes || 0} lançamento(s)</span>
      </div>
      <div class="negocio-nome">${n.logo ? `<img class="negocio-logo-mini" src="/fotos/${encodeURIComponent(n.logo)}" alt="">` : ""}${escapeHtml(n.nome)}</div>
      <div class="negocio-tags">
        <span class="tag tag-${n.tipo}">${TIPOS_LABEL[n.tipo]}</span>
        ${n.segmento ? '<span class="tag tag-segmento">' + escapeHtml(n.segmento) + "</span>" : ""}
      </div>

      <div class="negocio-infos">
        <div class="negocio-info">
          <span class="negocio-info-icone">&#128231;</span>
          <span>${n.email ? escapeHtml(n.email) : '<span class="texto-mutado">Sem e-mail</span>'}</span>
        </div>
        <div class="negocio-info">
          <span class="negocio-info-icone">&#9742;</span>
          <span>${n.telefone ? escapeHtml(n.telefone) : '<span class="texto-mutado">Sem telefone</span>'}</span>
        </div>
        ${n.tipo === "digital" && n.plataforma ? `<div class="negocio-info"><span class="negocio-info-icone">&#127760;</span><span>${escapeHtml(n.plataforma)}</span></div>` : ""}
        ${n.tipo === "fisico" && n.cidade ? `<div class="negocio-info"><span class="negocio-info-icone">&#128205;</span><span>${escapeHtml(n.endereco ? n.endereco + " — " : "")}${escapeHtml(n.cidade)}</span></div>` : ""}
        ${n.cnpj ? `<div class="negocio-info"><span class="negocio-info-icone">&#128203;</span><span>${escapeHtml(n.cnpj)}</span></div>` : ""}
      </div>

      <div class="negocio-stats">
        <div class="negocio-stat">
          <div class="rotulo">Receitas</div>
          <div class="valor valor-positivo">${fmtMoeda.format(n.total_receitas)}</div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">Despesas</div>
          <div class="valor valor-negativo">${fmtMoeda.format(n.total_despesas)}</div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">Lucro</div>
          <div class="valor ${resultado >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(resultado)}</div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">Margem</div>
          <div class="valor">${fmtPct.format(margem)}%</div>
        </div>
      </div>

      ${metaMensal > 0 ? htmlBarraMeta(receitasMes[n.id] || 0, metaMensal) : ""}

      <div class="negocio-acoes">
        <div class="negocio-investimento">Investido: ${fmtMoeda.format(n.investimento_inicial)}</div>
        <div class="negocio-botoes">
          <button class="negocio-detalhar" data-id="${n.id}">Ver detalhes</button>
          <button class="negocio-editar card-editar" data-id="${n.id}">Editar</button>
          <button class="negocio-excluir" data-id="${n.id}">Excluir</button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });

  container.querySelectorAll(".negocio-detalhar").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      abrirDetalheNegocio(parseInt(btn.dataset.id, 10));
    });
  });
  container.querySelectorAll(".negocio-editar").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const n = estado.negocios.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (n) abrirModalNegocio(n);
    });
  });
  container.querySelectorAll(".negocio-excluir").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      excluirNegocio(parseInt(btn.dataset.id, 10));
    });
  });
}

async function abrirDetalheNegocio(id) {
  try {
    const { json: negocio } = await api("/api/negocios/" + id);
    const { json: transacoes } = await api("/api/transacoes?negocio_id=" + id);

    const resultado = negocio.receitas - negocio.despesas;
    const margem = negocio.receitas > 0 ? (resultado / negocio.receitas) * 100 : 0;
    const ativo = negocio.status !== "inativo";

    document.getElementById("detalhe-titulo").textContent = negocio.nome;

    const infos = [
      ["Tipo", TIPOS_LABEL[negocio.tipo]],
      ["Status", ativo ? "Ativo" : "Inativo"],
      ["Segmento", negocio.segmento || "—"],
      ["CNPJ/CPF", negocio.cnpj || "—"],
      ["E-mail", negocio.email || "—"],
      ["Telefone", negocio.telefone || "—"],
      ["Data de início", formatarDataPt(negocio.data_inicio)],
      ["Investimento", fmtMoeda.format(negocio.investimento_inicial)],
    ];
    if (negocio.tipo === "digital") infos.push(["Plataforma", negocio.plataforma || "—"]);
    if (negocio.tipo === "fisico") infos.push(["Endereço", (negocio.endereco ? negocio.endereco + " — " : "") + (negocio.cidade || "")]);
    if (Number(negocio.meta_mensal) > 0) infos.push(["Meta mensal", fmtMoeda.format(negocio.meta_mensal)]);

    const maxMes = Math.max(...negocio.por_mes.map((m) => Math.max(m.receitas, m.despesas)), 1);

    const corpo = document.getElementById("detalhe-corpo");
    corpo.innerHTML = `
      <div class="detalhe-grafo">
        <div class="detalhe-grafo-cabecalho">
          <div class="detalhe-resultado ${resultado >= 0 ? "valor-positivo" : "valor-negativo"}">
            Resultado: ${fmtMoeda.format(resultado)}
          </div>
          <div class="detalhe-margem">Margem: <strong>${fmtPct.format(margem)}%</strong></div>
        </div>
        <div class="detalhe-grafo-barras" id="detalhe-grafo-barras">
          ${negocio.por_mes.length === 0
            ? '<div class="grafico-vazio">Sem lançamentos neste negócio ainda.</div>'
            : negocio.por_mes.map((m) => {
                const [ano, mes] = m.mes.split("-");
                const nomeMes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][parseInt(mes, 10) - 1];
                return `
                  <div class="detalhe-coluna">
                    <div class="detalhe-barras">
                      <div class="detalhe-barra receita" style="height: ${(m.receitas / maxMes) * 100}%"></div>
                      <div class="detalhe-barra despesa" style="height: ${(m.despesas / maxMes) * 100}%"></div>
                    </div>
                    <span>${nomeMes}</span>
                  </div>`;
              }).join("")}
        </div>
      </div>

      <div class="detalhe-infos">
        ${infos.map(([rotulo, valor]) => `
          <div class="detalhe-info">
            <span class="rotulo">${rotulo}</span>
            <span class="valor">${escapeHtml(valor)}</span>
          </div>`).join("")}
      </div>

      ${negocio.descricao ? `<div class="detalhe-descricao"><strong>Descrição:</strong> ${escapeHtml(negocio.descricao)}</div>` : ""}

      <div class="detalhe-lancamentos">
        <h4>Análise de investimentos aplicados</h4>
        ${(negocio.investimentos_vinculados || []).length === 0
          ? '<div class="texto-mutado">Nenhuma compra ou aplicação vinculada a este negócio. Vincule na aba Investimentos.</div>'
          : (() => {
              const itens = negocio.investimentos_vinculados;
              const porTipo = {};
              itens.forEach((v) => {
                const t = v.tipo || "Outros";
                porTipo[t] = (porTipo[t] || 0) + Number(v.valor_investido || 0);
              });
              const maxTipo = Math.max(...Object.values(porTipo), 1);
              return `
                <div class="analise-inv-resumo">
                  <div class="analise-inv-total">
                    <span class="rotulo">Total aplicado neste negócio</span>
                    <span class="valor">${fmtMoeda.format(negocio.total_investido_negocio || 0)}</span>
                  </div>
                  <div class="analise-inv-total">
                    <span class="rotulo">Itens comprados/aplicados</span>
                    <span class="valor">${itens.length}</span>
                  </div>
                </div>
                <div class="analise-inv-tipos">
                  ${Object.entries(porTipo)
                    .sort((a, b) => b[1] - a[1])
                    .map(([t, v]) => `
                      <div class="analise-inv-tipo">
                        <div class="analise-inv-tipo-topo">
                          <span>${escapeHtml(t)}</span>
                          <span>${fmtMoeda.format(v)}</span>
                        </div>
                        <div class="barra-trilho"><div class="barra-preenchida receita" style="width:${(v / maxTipo) * 100}%"></div></div>
                      </div>`).join("")}
                </div>
                <div class="tabela-wrapper">
                  <table class="tabela">
                    <thead>
                      <tr><th>Item</th><th>Tipo</th><th>Data</th><th class="alinhar-direita">Valor aplicado</th></tr>
                    </thead>
                    <tbody>
                      ${itens.map((v) => `
                        <tr>
                          <td>${escapeHtml(v.nome)}</td>
                          <td>${escapeHtml(v.tipo || "—")}</td>
                          <td>${formatarData(v.data_aplicacao)}</td>
                          <td class="alinhar-direita">${fmtMoeda.format(v.valor_investido)}</td>
                        </tr>`).join("")}
                    </tbody>
                  </table>
                </div>`;
            })()}
      </div>

      <div class="detalhe-lancamentos">
        <h4>Cripto &amp; Mineração vinculadas</h4>
        ${((negocio.cripto_vinculada || []).length === 0 && (negocio.rigs_vinculadas || []).length === 0)
          ? '<div class="texto-mutado">Nenhuma moeda ou rig vinculada a este negócio. Vincule na aba Cripto.</div>'
          : `
            <div class="analise-inv-resumo">
              <div class="analise-inv-total">
                <span class="rotulo">Valor em cripto</span>
                <span class="valor">${fmtMoeda.format(negocio.total_cripto_negocio || 0)}</span>
              </div>
              <div class="analise-inv-total">
                <span class="rotulo">Lucro mineração/dia</span>
                <span class="valor">${fmtMoeda.format((negocio.rigs_vinculadas || []).reduce((s, r) => s + (Number(r.producao_dia || 0) * Number(r.preco_moeda || 0) - (Number(r.potencia_w || 0) / 1000) * 24 * Number(r.tarifa_kwh || 0)), 0))}</span>
              </div>
            </div>
            ${(negocio.cripto_vinculada || []).length ? `
              <div class="tabela-wrapper">
                <table class="tabela">
                  <thead>
                    <tr><th>Moeda</th><th class="alinhar-direita">Qtd</th><th class="alinhar-direita">Valor total</th></tr>
                  </thead>
                  <tbody>
                    ${(negocio.cripto_vinculada || []).map((c) => `
                      <tr>
                        <td><strong>${escapeHtml(c.moeda)}</strong>${c.corretora ? ` <span class="texto-mutado">· ${escapeHtml(c.corretora)}</span>` : ""}</td>
                        <td class="alinhar-direita">${c.quantidade}</td>
                        <td class="alinhar-direita">${fmtMoeda.format(Number(c.quantidade || 0) * Number(c.preco_atual || 0))}</td>
                      </tr>`).join("")}
                  </tbody>
                </table>
              </div>` : ""}
            ${(negocio.rigs_vinculadas || []).length ? `
              <div class="tabela-wrapper" style="margin-top:10px">
                <table class="tabela">
                  <thead>
                    <tr><th>Rig</th><th>Moeda</th><th class="alinhar-direita">Lucro/dia</th></tr>
                  </thead>
                  <tbody>
                    ${(negocio.rigs_vinculadas || []).map((r) => {
                      const lucro = Number(r.producao_dia || 0) * Number(r.preco_moeda || 0) - (Number(r.potencia_w || 0) / 1000) * 24 * Number(r.tarifa_kwh || 0);
                      return `
                      <tr>
                        <td><strong>${escapeHtml(r.nome)}</strong></td>
                        <td>${escapeHtml(r.moeda || "—")}</td>
                        <td class="alinhar-direita ${lucro >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(lucro)}</td>
                      </tr>`; }).join("")}
                  </tbody>
                </table>
              </div>` : ""}`}
      </div>

      <div class="detalhe-lancamentos">
        <h4>Canais &amp; Lives vinculados</h4>
        ${(negocio.canais_vinculados || []).length === 0
          ? '<div class="texto-mutado">Nenhum canal vinculado a este negócio. Vincule na aba Canais &amp; Lives.</div>'
          : `
            <div class="analise-inv-resumo">
              <div class="analise-inv-total">
                <span class="rotulo">Receita mensal dos canais</span>
                <span class="valor">${fmtMoeda.format(negocio.receita_canais_negocio || 0)}</span>
              </div>
              <div class="analise-inv-total">
                <span class="rotulo">Canais vinculados</span>
                <span class="valor">${(negocio.canais_vinculados || []).length}</span>
              </div>
            </div>
            <div class="tabela-wrapper">
              <table class="tabela">
                <thead>
                  <tr><th>Canal</th><th>Plataforma</th><th>Formato</th><th class="alinhar-direita">Inscritos</th><th class="alinhar-direita">Receita/mês</th></tr>
                </thead>
                <tbody>
                  ${(negocio.canais_vinculados || []).map((c) => `
                    <tr>
                      <td><strong>${escapeHtml(c.nome)}</strong></td>
                      <td>${escapeHtml(c.plataforma || "—")}</td>
                      <td>${escapeHtml(c.formato || "—")}</td>
                      <td class="alinhar-direita">${Number(c.inscritos || 0).toLocaleString("pt-BR")}</td>
                      <td class="alinhar-direita valor-positivo">${Number(c.receita_mensal) > 0 ? fmtMoeda.format(c.receita_mensal) : "—"}</td>
                    </tr>`).join("")}
                </tbody>
              </table>
            </div>`}
      </div>

      <div class="detalhe-lancamentos">
        <h4>Anexos (${(negocio.anexos || []).length})</h4>
        <div class="anexos-area" id="anexos-lista">
          ${(negocio.anexos || [])
            .map(
              (a) => `
              <div class="anexo-item">
                <a href="/anexos/${encodeURIComponent(a.nome_arquivo)}" target="_blank" class="anexo-nome">&#128206; ${escapeHtml(truncar(a.nome_arquivo, 40))}</a>
                <button class="btn-icon anexo-excluir" data-id="${a.id}" title="Remover anexo">&times;</button>
              </div>`
            )
            .join("") || '<div class="texto-mutado">Nenhum anexo ainda.</div>'}
        </div>
        <div class="anexo-enviar">
          <input type="file" id="input-anexo" accept=".pdf,.png,.jpg,.jpeg,.webp" class="oculto">
          <button class="btn btn-secundario" id="btn-enviar-anexo">+ Anexar PDF ou imagem</button>
        </div>
      </div>

      <div class="detalhe-lancamentos">
        <h4>Lançamentos (${transacoes.length})</h4>
        <div class="tabela-wrapper">
          <table class="tabela">
            <thead>
              <tr><th>Data</th><th>Tipo</th><th>Categoria</th><th>Descrição</th><th class="alinhar-direita">Valor</th></tr>
            </thead>
            <tbody>
              ${transacoes.length === 0
                ? '<tr><td colspan="5" class="texto-mutado">Nenhum lançamento vinculado a este negócio.</td></tr>'
                : transacoes.map((t) => `
                    <tr>
                      <td>${formatarData(t.data)}</td>
                      <td><span class="tag tag-${t.tipo}">${t.tipo === "receita" ? "Receita" : "Despesa"}</span></td>
                      <td>${escapeHtml(t.categoria)}</td>
                      <td>${escapeHtml(t.descricao) || "—"}</td>
                      <td class="alinhar-direita ${t.tipo === "receita" ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(t.valor)}</td>
                    </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("modal-negocio-detalhe").classList.remove("oculto");

    const inputAnexo = document.getElementById("input-anexo");
    document.getElementById("btn-enviar-anexo").addEventListener("click", () => inputAnexo.click());
    inputAnexo.addEventListener("change", async () => {
      const arquivo = inputAnexo.files[0];
      if (!arquivo) return;
      const fd = new FormData();
      fd.append("arquivo", arquivo);
      try {
        const resp = await fetch(`/api/negocios/${id}/anexos`, { method: "POST", body: fd });
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.erro || "Erro ao enviar anexo.");
        mostrarToast("Anexo enviado!");
        abrirDetalheNegocio(id);
      } catch (err) {
        mostrarToast(err.message, true);
      }
    });
    document.querySelectorAll(".anexo-excluir").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!(await confirmar("Remover este anexo?"))) return;
        try {
          await api("/api/anexos/" + btn.dataset.id, { method: "DELETE" });
          mostrarToast("Anexo removido.");
          abrirDetalheNegocio(id);
        } catch (err) {
          mostrarToast(err.message, true);
        }
      });
    });
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

async function excluirNegocio(id) {
  const negocio = estado.negocios.find((n) => n.id === id);
  if (!negocio) return;
  if (!(await confirmar(`Excluir o negócio "${negocio.nome}"?\nAs transações vinculadas permanecerão como "Geral".`))) return;
  try {
    await api("/api/negocios/" + id, { method: "DELETE" });
    mostrarToast("Negócio excluído.");
    await carregarTudo();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

const formNegocio = document.getElementById("form-negocio");
const previewLogoNegocio = document.getElementById("foto-preview-negocio");
let editandoNegocioId = null;

function abrirModalNegocio(negocio) {
  formNegocio.reset();
  alternarCamposTipo();
  previewLogoNegocio.innerHTML = `
    <div class="avatar-grande">&#127970;</div>
    <button type="button" class="btn btn-secundario btn-foto" id="btn-selecionar-logo-negocio">Escolher logo</button>
    <input type="file" id="neg-logo" accept="image/*" class="oculto">
    <span class="foto-nome" id="logo-nome-negocio"></span>
  `;
  document.getElementById("btn-selecionar-logo-negocio").addEventListener("click", () => {
    document.getElementById("neg-logo").click();
  });
  document.getElementById("neg-logo").addEventListener("change", (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    document.getElementById("logo-nome-negocio").textContent = arquivo.name;
    const leitor = new FileReader();
    leitor.onload = (ev) => {
      const avatar = previewLogoNegocio.querySelector(".avatar-grande");
      avatar.innerHTML = `<img src="${ev.target.result}" alt="Pré-visualização">`;
    };
    leitor.readAsDataURL(arquivo);
  });

  editandoNegocioId = null;
  document.getElementById("modal-negocio-titulo").textContent = "Novo negócio";

  if (negocio) {
    editandoNegocioId = negocio.id;
    document.getElementById("modal-negocio-titulo").textContent = "Editar negócio";
    document.getElementById("neg-nome").value = negocio.nome || "";
    const radioTipo = document.querySelector(`input[name="neg-tipo"][value="${negocio.tipo}"]`);
    if (radioTipo) radioTipo.checked = true;
    const radioStatus = document.querySelector(`input[name="neg-status"][value="${negocio.status !== "inativo" ? "ativo" : "inativo"}"]`);
    if (radioStatus) radioStatus.checked = true;
    document.getElementById("neg-segmento").value = negocio.segmento || "";
    document.getElementById("neg-plataforma").value = negocio.plataforma || "";
    document.getElementById("neg-endereco").value = negocio.endereco || "";
    document.getElementById("neg-cidade").value = negocio.cidade || "";
    document.getElementById("neg-cnpj").value = negocio.cnpj || "";
    document.getElementById("neg-data-inicio").value = negocio.data_inicio || "";
    document.getElementById("neg-email").value = negocio.email || "";
    document.getElementById("neg-telefone").value = negocio.telefone || "";
    document.getElementById("neg-investimento").value =
      Number(negocio.investimento_inicial) > 0 ? negocio.investimento_inicial : "";
    document.getElementById("neg-meta").value =
      Number(negocio.meta_mensal) > 0 ? negocio.meta_mensal : "";
    document.getElementById("neg-descricao").value = negocio.descricao || "";
    alternarCamposTipo();
    if (negocio.logo) {
      const avatar = previewLogoNegocio.querySelector(".avatar-grande");
      avatar.innerHTML = `<img src="/fotos/${encodeURIComponent(negocio.logo)}?t=${Date.now()}" alt="Logo atual">`;
    }
  }

  document.getElementById("modal-negocio").classList.remove("oculto");
}

document.getElementById("btn-novo-negocio").addEventListener("click", () => abrirModalNegocio());

function alternarCamposTipo() {
  const tipo = document.querySelector('input[name="neg-tipo"]:checked').value;
  document.getElementById("campo-plataforma").style.display = tipo === "digital" ? "" : "none";
  document.getElementById("campo-endereco").style.display = tipo === "fisico" ? "" : "none";
}

document.querySelectorAll('input[name="neg-tipo"]').forEach((r) => {
  r.addEventListener("change", alternarCamposTipo);
});

formNegocio.addEventListener("submit", async (e) => {
  e.preventDefault();
  const tipo = document.querySelector('input[name="neg-tipo"]:checked').value;
  const status = document.querySelector('input[name="neg-status"]:checked').value;
  const dados = new FormData();
  dados.append("nome", document.getElementById("neg-nome").value.trim());
  dados.append("tipo", tipo);
  dados.append("status", status);
  dados.append("segmento", document.getElementById("neg-segmento").value.trim());
  dados.append("plataforma", tipo === "digital" ? document.getElementById("neg-plataforma").value.trim() : "");
  dados.append("endereco", tipo === "fisico" ? document.getElementById("neg-endereco").value.trim() : "");
  dados.append("cidade", tipo === "fisico" ? document.getElementById("neg-cidade").value.trim() : "");
  dados.append("cnpj", document.getElementById("neg-cnpj").value.trim());
  dados.append("data_inicio", document.getElementById("neg-data-inicio").value);
  dados.append("email", document.getElementById("neg-email").value.trim());
  dados.append("telefone", document.getElementById("neg-telefone").value.trim());
  dados.append("investimento_inicial", document.getElementById("neg-investimento").value || "0");
  dados.append("meta_mensal", document.getElementById("neg-meta").value || "0");
  dados.append("descricao", document.getElementById("neg-descricao").value.trim());
  const arquivo = document.getElementById("neg-logo").files[0];
  if (arquivo) dados.append("logo", arquivo);
  try {
    const url = editandoNegocioId ? "/api/negocios/" + editandoNegocioId : "/api/negocios";
    const resp = await fetch(url, { method: editandoNegocioId ? "PUT" : "POST", body: dados });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.erro || "Erro ao salvar negócio.");
    mostrarToast(editandoNegocioId ? "Negócio atualizado!" : "Negócio cadastrado!");
    editandoNegocioId = null;
    document.getElementById("modal-negocio").classList.add("oculto");
    await carregarTudo();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

async function carregarFinanceiro() {
  const filtroMes = document.getElementById("filtro-mes").value;
  const { json: resumo } = await api("/api/financeiro/resumo?mes=" + encodeURIComponent(filtroMes || ""));
  estado.resumo = resumo;

  document.getElementById("dash-receitas").textContent = fmtMoeda.format(resumo.receitas);
  document.getElementById("dash-despesas").textContent = fmtMoeda.format(resumo.despesas);
  document.getElementById("dash-saldo").textContent = fmtMoeda.format(resumo.saldo);
  document.getElementById("dash-saldo").className = "cartao-valor " + (resumo.saldo >= 0 ? "valor-positivo" : "valor-negativo");

  document.getElementById("fin-receitas").textContent = fmtMoeda.format(resumo.receitas);
  document.getElementById("fin-despesas").textContent = fmtMoeda.format(resumo.despesas);
  document.getElementById("fin-saldo").textContent = fmtMoeda.format(resumo.saldo);
  document.getElementById("fin-saldo").className = "cartao-valor " + (resumo.saldo >= 0 ? "valor-positivo" : "valor-negativo");
  document.getElementById("fin-lucratividade").textContent = fmtPct.format(resumo.lucratividade * 100) + "%";

  document.getElementById("fin-folha").textContent = fmtMoeda.format(resumo.folha_mensal);
  document.getElementById("fin-folha-qtd").textContent = resumo.qtd_funcionarios + " funcionário(s)";
  const resultadoFolha = resumo.saldo - resumo.folha_mensal;
  const elResultadoFolha = document.getElementById("fin-resultado-folha");
  elResultadoFolha.textContent = fmtMoeda.format(resultadoFolha);
  elResultadoFolha.className = "cartao-valor " + (resultadoFolha >= 0 ? "valor-positivo" : "valor-negativo");

  document.getElementById("dash-negocios").textContent = estado.negocios.length;
  document.getElementById("dash-funcionarios").textContent = resumo.qtd_funcionarios;
  document.getElementById("dash-folha").textContent = "Folha: " + fmtMoeda.format(resumo.folha_mensal);

  renderizarResumoDashboard();
  renderizarGraficoMensal(resumo.por_mes);
  renderizarDesempenho(resumo.por_negocio);
  preencherMeses(resumo.meses);
  renderizarGraficosDashboard(resumo);
}

const CORES_PALETTE = ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#06b6d4", "#ef4444", "#64748b"];

function renderizarGraficosDashboard(resumo) {
  const despesas = (resumo.por_categoria || [])
    .filter((c) => c.tipo === "despesa")
    .slice(0, 8);
  const donut = document.getElementById("grafico-donut");
  const legenda = document.getElementById("donut-legenda");

  const total = despesas.reduce((s, c) => s + Number(c.total || 0), 0);
  if (!despesas.length || total <= 0) {
    donut.style.display = "none";
    legenda.innerHTML = '<li class="texto-mutado">Sem despesas registradas ainda.</li>';
  } else {
    donut.style.display = "";
    let acumulado = 0;
    const partes = despesas.map((c, i) => {
      const pctIni = (acumulado / total) * 100;
      acumulado += Number(c.total || 0);
      const pctFim = (acumulado / total) * 100;
      return `${CORES_PALETTE[i % CORES_PALETTE.length]} ${pctIni}% ${pctFim}%`;
    });
    donut.style.background = `conic-gradient(${partes.join(",")})`;
    legenda.innerHTML = despesas
      .map(
        (c, i) => `
        <li>
          <span class="cor-dot" style="background:${CORES_PALETTE[i % CORES_PALETTE.length]}"></span>
          <span class="legenda-nome">${escapeHtml(truncar(c.categoria, 16))}</span>
          <strong>${fmtMoeda.format(c.total)}</strong>
        </li>`
      )
      .join("");
  }

  const container = document.getElementById("grafico-linha");
  const meses = resumo.por_mes || [];
  if (!meses.length) {
    container.innerHTML = '<div class="grafico-vazio">Sem lançamentos para montar a evolução.</div>';
    return;
  }
  const ultimos = meses.slice(-12);
  const w = 560;
  const h = 200;
  const padL = 8;
  const padB = 22;
  const maxVal = Math.max(...ultimos.map((m) => Math.max(m.receitas, m.despesas)), 1);
  const pontosX = (i) => padL + (i / Math.max(ultimos.length - 1, 1)) * (w - padL * 2);
  const pontosY = (v) => h - padB - (v / maxVal) * (h - padB - 14);

  const linha = (campo) =>
    ultimos.map((m, i) => `${pontosX(i)},${pontosY(m[campo]).toFixed(1)}`).join(" ");

  const rotulosMeses = ultimos
    .map((m, i) => {
      if (ultimos.length > 7 && i % 2 !== 0 && i !== ultimos.length - 1) return "";
      const nomeMes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][parseInt(m.mes.split("-")[1], 10) - 1];
      return `<text x="${pontosX(i)}" y="${h - 6}" text-anchor="middle" font-size="10" fill="#94a3b8">${nomeMes}</text>`;
    })
    .join("");

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto">
      ${[0.25, 0.5, 0.75, 1].map((f) => `<line x1="${padL}" y1="${pontosY(maxVal * f)}" x2="${w - padL}" y2="${pontosY(maxVal * f)}" stroke="#eef1f7" stroke-width="1"/>`).join("")}
      <polyline points="${linha("receitas")}" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linejoin="round"/>
      <polyline points="${linha("despesas")}" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linejoin="round"/>
      ${ultimos.map((m, i) => `<circle cx="${pontosX(i)}" cy="${pontosY(m.receitas)}" r="3" fill="#10b981"/><circle cx="${pontosX(i)}" cy="${pontosY(m.despesas)}" r="3" fill="#ef4444"/>`).join("")}
      ${rotulosMeses}
    </svg>
    <div class="legenda-grafico">
      <span class="legenda-item"><i class="ponto-legenda receita"></i> Receitas</span>
      <span class="legenda-item"><i class="ponto-legenda despesa"></i> Despesas</span>
    </div>`;
}

function renderizarGraficoMensal(porMes) {
  const container = document.getElementById("grafico-mensal");
  const vazio = document.getElementById("grafico-vazio");
  if (!porMes || porMes.length === 0) {
    container.innerHTML = '<div id="grafico-vazio" class="grafico-vazio">Sem lançamentos no período para exibir o gráfico.</div>';
    return;
  }
  // A API pode não enviar "saldo" em por_mes — normaliza antes de calcular alturas
  porMes = porMes.map((m) => {
    const receitas = Number(m.receitas || 0);
    const despesas = Number(m.despesas || 0);
    const saldo = m.saldo === undefined || m.saldo === null ? receitas - despesas : Number(m.saldo);
    return { ...m, receitas, despesas, saldo };
  });
  const max = Math.max(...porMes.map((m) => Math.max(m.receitas, m.despesas, Math.abs(m.saldo))), 1);

  container.innerHTML = "";
  porMes.forEach((m) => {
    const [ano, mes] = m.mes.split("-");
    const nomeMes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][parseInt(mes, 10) - 1];
    const altura = (valor) => Math.max((valor / max) * 100, 2);
    const coluna = document.createElement("div");
    coluna.className = "grafico-coluna";
    coluna.innerHTML = `
      <div class="valores">
        <strong>${fmtMoeda.format(m.saldo)}</strong><br>
        <span>${fmtMoeda.format(m.receitas)} / ${fmtMoeda.format(m.despesas)}</span>
      </div>
      <div class="grafico-barras-linhas">
        <div class="grafico-barra receita" style="height: ${altura(m.receitas)}%"></div>
        <div class="grafico-barra despesa" style="height: ${altura(m.despesas)}%"></div>
        <div class="grafico-barra saldo" style="height: ${altura(Math.abs(m.saldo))}%"></div>
      </div>
      <div class="rotulo">${nomeMes}/${ano.slice(2)}</div>
    `;
    container.appendChild(coluna);
  });
}

function renderizarDesempenho(porNegocio) {
  const container = document.getElementById("desempenho-negocios");
  const vazio = document.getElementById("desempenho-vazio");
  const dados = porNegocio || [];
  container.innerHTML = "";
  if (dados.length === 0) {
    container.innerHTML = '<div id="desempenho-vazio" class="grafico-vazio">Cadastre negócios para ver o desempenho.</div>';
    return;
  }

  const maxTotal = Math.max(...dados.map((n) => Math.max(n.receitas, n.despesas)), 1);

  dados.forEach((n) => {
    const resultado = n.receitas - n.despesas;
    const pctReceita = (n.receitas / maxTotal) * 100;
    const pctDespesa = (n.despesas / maxTotal) * 100;
    const item = document.createElement("div");
    item.className = "desempenho-item";
    item.innerHTML = `
      <div class="desempenho-cabecalho">
        <div class="desempenho-nome">
          <span class="tag tag-${n.tipo}">${TIPOS_LABEL[n.tipo]}</span>
          <span>${escapeHtml(n.nome)}</span>
        </div>
        <div class="desempenho-resultado ${resultado >= 0 ? "valor-positivo" : "valor-negativo"}">
          ${fmtMoeda.format(resultado)}
        </div>
      </div>
      <div class="desempenho-barras">
        <div class="desempenho-barra-item">
          <div class="rotulo"><span>Receitas</span><span>${fmtMoeda.format(n.receitas)}</span></div>
          <div class="barra-trilho"><div class="barra-preenchida receita" style="width: ${pctReceita}%"></div></div>
        </div>
        <div class="desempenho-barra-item">
          <div class="rotulo"><span>Despesas</span><span>${fmtMoeda.format(n.despesas)}</span></div>
          <div class="barra-trilho"><div class="barra-preenchida despesa" style="width: ${pctDespesa}%"></div></div>
        </div>
      </div>
    `;
    container.appendChild(item);
  });
}

function renderizarMetasDashboard() {
  const painel = document.getElementById("painel-metas-dash");
  const container = document.getElementById("dash-metas");
  if (!painel || !container) return;

  const receitasMes = receitasDoMesPorNegocio();
  const comMeta = estado.negocios
    .filter((n) => Number(n.meta_mensal || 0) > 0)
    .map((n) => {
      const meta = Number(n.meta_mensal);
      const rec = receitasMes[n.id] || 0;
      return { nome: n.nome, tipo: n.tipo, meta, rec, pct: Math.min(100, (rec / meta) * 100), bateu: rec >= meta };
    })
    .sort((a, b) => b.pct - a.pct);

  painel.classList.toggle("oculto", comMeta.length === 0);
  container.innerHTML = "";

  comMeta.forEach((m) => {
    const item = document.createElement("div");
    item.className = "desempenho-item";
    item.innerHTML = `
      <div class="desempenho-cabecalho">
        <div class="desempenho-nome">
          <span class="tag tag-${m.tipo}">${TIPOS_LABEL[m.tipo]}</span>
          <span>${escapeHtml(m.nome)}</span>
          ${m.bateu ? '<span class="tag tag-receita">Meta batida!</span>' : ""}
        </div>
        <div class="desempenho-resultado ${m.bateu ? "valor-positivo" : ""}">
          ${fmtPct.format(m.pct)}%
        </div>
      </div>
      <div class="desempenho-barras">
        <div class="desempenho-barra-item">
          <div class="rotulo"><span>Faturado no mês</span><span>${fmtMoeda.format(m.rec)} / ${fmtMoeda.format(m.meta)}</span></div>
          <div class="barra-trilho"><div class="barra-preenchida ${m.bateu ? "receita" : ""}" style="width:${m.pct}%"></div></div>
        </div>
      </div>
    `;
    container.appendChild(item);
  });
}

function renderizarResumoDashboard() {
  const tbodyNegocios = document.getElementById("dash-tabela-negocios");
  tbodyNegocios.innerHTML = "";
  estado.resumo.por_negocio.forEach((n) => {
    const resultado = n.receitas - n.despesas;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(n.nome)}</td>
      <td><span class="tag tag-${n.tipo}">${TIPOS_LABEL[n.tipo]}</span></td>
      <td class="valor-positivo">${fmtMoeda.format(n.receitas)}</td>
      <td class="valor-negativo">${fmtMoeda.format(n.despesas)}</td>
      <td class="${resultado >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(resultado)}</td>
    `;
    tbodyNegocios.appendChild(tr);
  });

  const tbodyCat = document.getElementById("dash-tabela-categorias");
  tbodyCat.innerHTML = "";
  estado.resumo.por_categoria.forEach((c) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(c.categoria)}</td>
      <td><span class="tag tag-${c.tipo}">${c.tipo === "receita" ? "Receita" : "Despesa"}</span></td>
      <td class="${c.tipo === "receita" ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(c.total)}</td>
    `;
    tbodyCat.appendChild(tr);
  });
}

function preencherMeses(meses) {
  const select = document.getElementById("filtro-mes");
  const atual = select.value;
  select.innerHTML = '<option value="">Todos os meses</option>';
  meses.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = m;
    const [ano, mes] = m.split("-");
    opt.textContent = `${mes}/${ano}`;
    select.appendChild(opt);
  });
  if (atual) select.value = atual;
}

function preencherFiltros() {
  const selectNeg = document.getElementById("filtro-negocio");
  const atual = selectNeg.value;
  selectNeg.innerHTML = '<option value="">Todos os negócios</option>';
  estado.negocios.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = n.nome;
    selectNeg.appendChild(opt);
  });
  if (atual) selectNeg.value = atual;

  const selectTrans = document.getElementById("trans-negocio");
  selectTrans.innerHTML = '<option value="">Geral (sem negócio vinculado)</option>';
  estado.negocios.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = n.nome;
    selectTrans.appendChild(opt);
  });

  const selectContato = document.getElementById("trans-contato");
  const contatoAtual = selectContato.value;
  selectContato.innerHTML = '<option value="">Não especificado</option>';
  estado.contatos.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.nome + (c.empresa ? " (" + c.empresa + ")" : "");
    selectContato.appendChild(opt);
  });
  if (contatoAtual) selectContato.value = contatoAtual;

  const selectOpNeg = document.getElementById("filtro-op-negocio");
  if (selectOpNeg) {
    const atualOp = selectOpNeg.value;
    selectOpNeg.innerHTML = '<option value="">Todos</option>';
    estado.negocios.forEach((n) => {
      const opt = document.createElement("option");
      opt.value = n.id;
      opt.textContent = n.nome;
      selectOpNeg.appendChild(opt);
    });
    if (atualOp) selectOpNeg.value = atualOp;
  }
}

async function carregarTransacoes() {
  const mes = document.getElementById("filtro-mes").value;
  const negocio = document.getElementById("filtro-negocio").value;
  const tipo = document.getElementById("filtro-tipo").value;
  const params = new URLSearchParams();
  if (mes) params.set("mes", mes);
  if (negocio) params.set("negocio_id", negocio);
  if (tipo) params.set("tipo", tipo);
  const { json } = await api("/api/transacoes?" + params.toString());
  estado.transacoes = itens(json);
  renderizarTransacoes();
}

function renderizarTransacoes() {
  const tbody = document.getElementById("tabela-transacoes");
  const vazio = document.getElementById("vazio-transacoes");
  tbody.innerHTML = "";

  const termo = (estado.buscaTransacoes || "").toLowerCase();
  const lista = termo
    ? estado.transacoes.filter((t) => {
        const negocio = estado.negocios.find((n) => n.id === t.negocio_id);
        const nome = negocio ? negocio.nome : "Geral";
        return (t.descricao + " " + t.categoria + " " + nome).toLowerCase().includes(termo);
      })
    : estado.transacoes;
  vazio.classList.toggle("oculto", lista.length > 0);

  lista.forEach((t) => {
    const negocio = estado.negocios.find((n) => n.id === t.negocio_id);
    const contato = estado.contatos.find((c) => c.id === t.contato_id);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${formatarData(t.data)}</td>
      <td><span class="tag tag-${t.tipo}">${t.tipo === "receita" ? "Receita" : "Despesa"}</span></td>
      <td>${escapeHtml(t.categoria)}</td>
      <td>${negocio ? escapeHtml(negocio.nome) : '<span class="texto-mutado">Geral</span>'}</td>
      <td>${escapeHtml(t.descricao) || "&mdash;"}${contato ? ` <span class="tag tag-contato-trans">${escapeHtml(contato.nome)}</span>` : ""}</td>
      <td class="alinhar-direita ${t.tipo === "receita" ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(t.valor)}</td>
      <td class="alinhar-direita"><button class="btn-icon" data-id="${t.id}" title="Excluir">&times;</button></td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll(".btn-icon").forEach((btn) => {
    btn.addEventListener("click", () => excluirTransacao(parseInt(btn.dataset.id, 10)));
  });
}

function formatarData(data) {
  if (!data) return "—";
  const partes = data.split("-");
  if (partes.length !== 3) return data;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

async function excluirTransacao(id) {
  const t = estado.transacoes.find((x) => x.id === id);
  if (!t) return;
  if (!(await confirmar(`Excluir ${t.tipo === "receita" ? "receita" : "despesa"} de ${fmtMoeda.format(t.valor)}?`))) return;
  try {
    await api("/api/transacoes/" + id, { method: "DELETE" });
    mostrarToast("Transação excluída.");
    await carregarTudo();
    await carregarTransacoes();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

document.getElementById("btn-nova-transacao").addEventListener("click", () => {
  const form = document.getElementById("form-transacao");
  form.reset();
  document.querySelector('input[name="trans-tipo"][value="receita"]').checked = true;
  document.getElementById("trans-data").value = hoje();
  document.getElementById("modal-transacao").classList.remove("oculto");
});

document.getElementById("form-transacao").addEventListener("submit", async (e) => {
  e.preventDefault();
  const tipo = document.querySelector('input[name="trans-tipo"]:checked').value;
  const dados = {
    tipo,
    valor: document.getElementById("trans-valor").value,
    data: document.getElementById("trans-data").value,
    categoria: document.getElementById("trans-categoria").value,
    negocio_id: document.getElementById("trans-negocio").value || null,
    contato_id: document.getElementById("trans-contato").value || null,
    recorrente: document.getElementById("trans-recorrente").checked,
    descricao: document.getElementById("trans-descricao").value.trim(),
  };
  try {
    await api("/api/transacoes", { method: "POST", corpo: JSON.stringify(dados) });
    mostrarToast(tipo === "receita" ? "Receita registrada!" : "Despesa registrada!");
    document.getElementById("modal-transacao").classList.add("oculto");
    await carregarTudo();
    await carregarTransacoes();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

["filtro-mes", "filtro-negocio", "filtro-tipo"].forEach((id) => {
  document.getElementById(id).addEventListener("change", async () => {
    await carregarFinanceiro();
    await carregarTransacoes();
  });
});

async function carregarFuncionarios() {
  const { json } = await api("/api/funcionarios");
  estado.funcionarios = json;
  renderizarFuncionarios();
}

function formatarDataPt(data) {
  if (!data) return "—";
  const partes = data.split("-");
  if (partes.length !== 3) return data;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

const MESES_CURTOS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

function mesCurto(data) {
  if (!data) return "";
  const partes = data.split("-");
  if (partes.length !== 3) return "";
  const mes = MESES_CURTOS[parseInt(partes[1], 10) - 1] || "";
  return mes ? `${mes}/${partes[0].slice(2)}` : "";
}

function renderizarFuncionarios() {
  const container = document.getElementById("lista-funcionarios");
  const vazio = document.getElementById("vazio-funcionarios");
  container.innerHTML = "";

  const termo = (estado.buscaFuncionarios || "").toLowerCase();
  const lista = termo
    ? estado.funcionarios.filter((f) => (f.nome + " " + (f.funcao || "")).toLowerCase().includes(termo))
    : estado.funcionarios;
  vazio.classList.toggle("oculto", lista.length > 0);

  lista.forEach((f) => {
    const entrada = f.ponto_entrada || "—";
    const saida = f.ponto_saida || "—";
    const pontoCompleto = f.ponto_entrada && f.ponto_saida;

    const card = document.createElement("div");
    card.className = "cartao-funcionario";
    card.innerHTML = `
      <div class="funcionario-cabecalho">
        ${f.foto
          ? `<img class="funcionario-foto" src="/fotos/${encodeURIComponent(f.foto)}" alt="Foto de ${escapeHtml(f.nome)}">`
          : `<div class="funcionario-foto-placeholder">${escapeHtml(f.nome.charAt(0).toUpperCase())}</div>`}
        <div>
          <div class="funcionario-nome">${escapeHtml(f.nome)}</div>
          <div class="funcionario-funcao">${f.funcao ? escapeHtml(f.funcao) : "Sem função definida"}</div>
        </div>
      </div>
      <div class="funcionario-corpo">
        <div class="funcionario-dados">
          <div class="funcionario-dado">
            <div class="rotulo">Nascimento</div>
            <div class="valor">${formatarDataPt(f.data_nascimento)}</div>
          </div>
          <div class="funcionario-dado">
            <div class="rotulo">Admissão</div>
            <div class="valor">${formatarDataPt(f.data_admissao)}</div>
          </div>
          <div class="funcionario-dado">
            <div class="rotulo">Salário</div>
            <div class="valor">${Number(f.salario) > 0 ? fmtMoeda.format(f.salario) : "—"}</div>
          </div>
          <div class="funcionario-dado">
            <div class="rotulo">Ponto hoje</div>
            <div class="valor">${entrada === "—" ? "—" : formatarHora(entrada) + " / " + (saida === "—" ? "—" : formatarHora(saida))}</div>
          </div>
        </div>
        <div class="ponto-hoje">
          <div class="rotulo">Ponto de hoje</div>
          <div class="ponto-horas">
            <div class="ponto-hora">
              <div class="legenda">Entrada</div>
              <div class="hora ${entrada === "—" ? "pendente" : ""}">${formatarHora(entrada)}</div>
            </div>
            <div class="ponto-hora">
              <div class="legenda">Saída</div>
              <div class="hora ${saida === "—" ? "pendente" : ""}">${formatarHora(saida)}</div>
            </div>
          </div>
        </div>
        <div class="funcionario-acoes">
          <button class="btn-ponto ${pontoCompleto ? "desabilitado" : ""}" data-id="${f.id}">
            ${pontoCompleto ? "Ponto completo" : entrada === "—" ? "&#9200; Registrar entrada" : "&#9200; Registrar saída"}
          </button>
          <button class="btn-pontos" data-id="${f.id}">Histórico</button>
        </div>
      </div>
      <div class="funcionario-rodape">
        <span class="info">${f.qtd_pontos} registro(s) de ponto</span>
        <button class="negocio-excluir funcionario-excluir" data-id="${f.id}">Excluir</button>
      </div>
    `;
    container.appendChild(card);
  });

  container.querySelectorAll(".btn-ponto").forEach((btn) => {
    btn.addEventListener("click", () => baterPonto(parseInt(btn.dataset.id, 10)));
  });
  container.querySelectorAll(".btn-pontos").forEach((btn) => {
    btn.addEventListener("click", () => verPontos(parseInt(btn.dataset.id, 10)));
  });
  container.querySelectorAll(".funcionario-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirFuncionario(parseInt(btn.dataset.id, 10)));
  });
}

function formatarHora(hora) {
  if (!hora || hora === "—") return "—";
  const partes = hora.split(":");
  if (partes.length < 2) return hora;
  return partes[0] + ":" + partes[1];
}

function formatarDuracao(entrada, saida) {
  if (!entrada || !saida) return "—";
  const [h1, m1] = entrada.split(":").map(Number);
  const [h2, m2] = saida.split(":").map(Number);
  if (isNaN(h1) || isNaN(h2)) return "—";
  let min = h2 * 60 + m2 - (h1 * 60 + m1);
  if (min < 0) min += 1440;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}min`;
}

async function baterPonto(id) {
  try {
    const { json } = await api("/api/funcionarios/" + id + "/ponto", { method: "POST" });
    const func = estado.funcionarios.find((f) => f.id === id);
    const nome = func ? func.nome : "";
    if (json.tipo === "entrada") {
      mostrarToast(`Entrada registrada para ${nome} às ${formatarHora(json.hora)}.`);
    } else {
      mostrarToast(`Saída registrada para ${nome} às ${formatarHora(json.hora)}.`);
    }
    await carregarFuncionarios();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

async function excluirFuncionario(id) {
  const func = estado.funcionarios.find((f) => f.id === id);
  if (!func) return;
  if (!(await confirmar(`Excluir o funcionário "${func.nome}"?\nOs pontos dele também serão removidos.`))) return;
  try {
    await api("/api/funcionarios/" + id, { method: "DELETE" });
    mostrarToast("Funcionário excluído.");
    await carregarFuncionarios();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

async function verPontos(id) {
  const func = estado.funcionarios.find((f) => f.id === id);
  if (!func) return;
  try {
    const { json: pontos } = await api("/api/funcionarios/" + id + "/pontos");
    document.querySelector("#modal-pontos h3").textContent = "Pontos de " + func.nome;

    const tbody = document.getElementById("tabela-pontos");
    tbody.innerHTML = "";
    const vazio = document.getElementById("vazio-pontos");
    vazio.classList.toggle("oculto", pontos.length > 0);

    let totalMin = 0;
    let dias = 0;
    pontos.forEach((p) => {
      const dur = formatarDuracao(p.hora_entrada, p.hora_saida);
      if (p.hora_entrada && p.hora_saida) {
        const [h1, m1] = p.hora_entrada.split(":").map(Number);
        const [h2, m2] = p.hora_saida.split(":").map(Number);
        let min = h2 * 60 + m2 - (h1 * 60 + m1);
        if (min < 0) min += 1440;
        totalMin += min;
        dias += 1;
      }
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${formatarDataPt(p.data)}</td>
        <td>${formatarHora(p.hora_entrada)}</td>
        <td>${formatarHora(p.hora_saida)}</td>
        <td class="alinhar-direita">${dur}</td>
      `;
      tbody.appendChild(tr);
    });

    const horas = Math.floor(totalMin / 60);
    const minRest = totalMin % 60;
    document.getElementById("pontos-resumo").innerHTML = `
      <div class="resumo-item"><div class="rotulo">Dias registrados</div><div class="valor">${dias}</div></div>
      <div class="resumo-item"><div class="rotulo">Total trabalhado</div><div class="valor">${horas}h ${minRest}min</div></div>
      <div class="resumo-item"><div class="rotulo">Média por dia</div><div class="valor">${dias ? formatarMedia(totalMin, dias) : "—"}</div></div>
    `;

    document.getElementById("modal-pontos").classList.remove("oculto");
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

function formatarMedia(totalMin, dias) {
  const media = Math.round(totalMin / dias);
  return `${Math.floor(media / 60)}h ${media % 60}min`;
}

const formFuncionario = document.getElementById("form-funcionario");
const fotoInput = document.getElementById("func-foto");
const fotoPreview = document.getElementById("foto-preview");

document.getElementById("btn-novo-funcionario").addEventListener("click", () => {
  formFuncionario.reset();
  fotoPreview.innerHTML = `
    <div class="avatar-grande">F</div>
    <button type="button" class="btn btn-secundario btn-foto" id="btn-selecionar-foto">Escolher foto</button>
    <input type="file" id="func-foto" accept="image/*" class="oculto">
    <span class="foto-nome" id="foto-nome"></span>
  `;
  document.getElementById("modal-funcionario").classList.remove("oculto");
  document.getElementById("btn-selecionar-foto").addEventListener("click", () => fotoInput.click());
  document.getElementById("func-foto").addEventListener("change", (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    document.getElementById("foto-nome").textContent = arquivo.name;
    const leitor = new FileReader();
    leitor.onload = (ev) => {
      const avatar = fotoPreview.querySelector(".avatar-grande");
      avatar.innerHTML = `<img src="${ev.target.result}" alt="Pré-visualização">`;
    };
    leitor.readAsDataURL(arquivo);
  });
});

formFuncionario.addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = new FormData();
  dados.append("nome", document.getElementById("func-nome").value.trim());
  dados.append("data_nascimento", document.getElementById("func-nascimento").value);
  dados.append("data_admissao", document.getElementById("func-admissao").value);
  dados.append("funcao", document.getElementById("func-funcao").value.trim());
  dados.append("salario", document.getElementById("func-salario").value || "0");
  const arquivo = document.getElementById("func-foto").files[0];
  if (arquivo) dados.append("foto", arquivo);

  try {
    const resp = await fetch("/api/funcionarios", { method: "POST", body: dados });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.erro || "Erro ao cadastrar.");
    mostrarToast("Funcionário cadastrado!");
    document.getElementById("modal-funcionario").classList.add("oculto");
    await carregarFuncionarios();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

async function carregarVeiculos() {
  const { json } = await api("/api/veiculos");
  estado.veiculos = itens(json);
  renderizarVeiculos();
}

function renderizarResumoVeiculos() {
  const proprios = estado.veiculos.filter((v) => v.propriedade === "proprio").length;
  const alugados = estado.veiculos.filter((v) => v.propriedade === "alugado").length;
  const custo = estado.veiculos.reduce((s, v) => s + Number(v.custo || 0), 0);

  document.getElementById("vei-total").textContent = estado.veiculos.length;
  document.getElementById("vei-proprios").textContent = proprios;
  document.getElementById("vei-alugados").textContent = alugados;
  document.getElementById("vei-custo").textContent = fmtMoeda.format(custo);
}

function renderizarVeiculos() {
  const container = document.getElementById("lista-veiculos");
  const vazio = document.getElementById("vazio-veiculos");
  container.innerHTML = "";

  const termo = (estado.buscaVeiculos || "").toLowerCase();
  const lista = termo
    ? estado.veiculos.filter((v) => (v.modelo + " " + (v.placa || "") + " " + (v.cor || "") + " " + (v.tipo_veiculo || "")).toLowerCase().includes(termo))
    : estado.veiculos;
  vazio.classList.toggle("oculto", lista.length > 0);
  renderizarResumoVeiculos();

  lista.forEach((v) => {
    const proprio = v.propriedade === "proprio";
    const card = document.createElement("div");
    card.className = "cartao-veiculo";
    card.innerHTML = `
      <div class="veiculo-cabecalho">
        ${v.foto
          ? `<img class="veiculo-foto" src="/fotos/${encodeURIComponent(v.foto)}" alt="Foto de ${escapeHtml(v.modelo)}">`
          : `<div class="veiculo-icone ${proprio ? "" : "alugado"}">${proprio ? "&#128663;" : "&#128196;"}</div>`}
        <div>
          <div class="veiculo-modelo">${escapeHtml(v.modelo)}</div>
          <div class="veiculo-tipo">${v.tipo_veiculo ? escapeHtml(v.tipo_veiculo) : "Veículo"}</div>
        </div>
      </div>
      <div class="veiculo-corpo">
        <div class="veiculo-dados">
          <div class="veiculo-dado">
            <div class="rotulo">Placa</div>
            <div class="valor">${v.placa ? escapeHtml(v.placa) : "—"}</div>
          </div>
          <div class="veiculo-dado">
            <div class="rotulo">Ano</div>
            <div class="valor">${v.ano ? v.ano : "—"}</div>
          </div>
          <div class="veiculo-dado">
            <div class="rotulo">Cor</div>
            <div class="valor">${v.cor ? escapeHtml(v.cor) : "—"}</div>
          </div>
          <div class="veiculo-dado">
            <div class="rotulo">Custo</div>
            <div class="valor">${Number(v.custo) > 0 ? fmtMoeda.format(v.custo) + "/mês" : "—"}</div>
          </div>
        </div>
        ${v.observacoes ? `<div class="veiculo-observacoes">${escapeHtml(v.observacoes)}</div>` : ""}
        <div class="veiculo-tags">
          <span class="tag tag-${proprio ? "proprio" : "alugado"}">${proprio ? "Próprio" : "Alugado"}</span>
        </div>
      </div>
      <div class="veiculo-rodape">
        <span class="info">${proprio ? "Bem da empresa" : "Contrato de aluguel"}</span>
        <button class="negocio-excluir veiculo-excluir" data-id="${v.id}">Excluir</button>
      </div>
    `;
    container.appendChild(card);
  });

  container.querySelectorAll(".veiculo-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirVeiculo(parseInt(btn.dataset.id, 10)));
  });
}

async function excluirVeiculo(id) {
  const veiculo = estado.veiculos.find((v) => v.id === id);
  if (!veiculo) return;
  if (!(await confirmar(`Excluir o veículo "${veiculo.modelo}"?`))) return;
  try {
    await api("/api/veiculos/" + id, { method: "DELETE" });
    mostrarToast("Veículo excluído.");
    await carregarVeiculos();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

const formVeiculo = document.getElementById("form-veiculo");
const fotoInputVeiculo = document.getElementById("vei-foto");
const fotoPreviewVeiculo = document.getElementById("foto-preview-veiculo");

document.getElementById("btn-novo-veiculo").addEventListener("click", () => {
  formVeiculo.reset();
  fotoPreviewVeiculo.innerHTML = `
    <div class="avatar-grande">&#128663;</div>
    <button type="button" class="btn btn-secundario btn-foto" id="btn-selecionar-foto-veiculo">Escolher foto</button>
    <input type="file" id="vei-foto" accept="image/*" class="oculto">
    <span class="foto-nome" id="foto-nome-veiculo"></span>
  `;
  document.querySelector('input[name="vei-propriedade"][value="proprio"]').checked = true;
  atualizarCustoLabel();
  document.getElementById("modal-veiculo").classList.remove("oculto");
  document.getElementById("btn-selecionar-foto-veiculo").addEventListener("click", () => fotoInputVeiculo.click());
  document.getElementById("vei-foto").addEventListener("change", (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    document.getElementById("foto-nome-veiculo").textContent = arquivo.name;
    const leitor = new FileReader();
    leitor.onload = (ev) => {
      const avatar = fotoPreviewVeiculo.querySelector(".avatar-grande");
      avatar.innerHTML = `<img src="${ev.target.result}" alt="Pré-visualização">`;
    };
    leitor.readAsDataURL(arquivo);
  });
});

function atualizarCustoLabel() {
  const proprio = document.querySelector('input[name="vei-propriedade"]:checked').value === "proprio";
  document.getElementById("vei-custo-label").textContent = proprio
    ? "Valor (R$) — de aquisição ou estimado"
    : "Custo mensal (R$) — para alugados";
}

document.querySelectorAll('input[name="vei-propriedade"]').forEach((r) => {
  r.addEventListener("change", atualizarCustoLabel);
});

formVeiculo.addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = new FormData();
  dados.append("modelo", document.getElementById("vei-modelo").value.trim());
  dados.append("tipo_veiculo", document.getElementById("vei-tipo-veiculo").value);
  dados.append("placa", document.getElementById("vei-placa").value.trim());
  dados.append("ano", document.getElementById("vei-ano").value);
  dados.append("cor", document.getElementById("vei-cor").value.trim());
  dados.append("propriedade", document.querySelector('input[name="vei-propriedade"]:checked').value);
  dados.append("custo", document.getElementById("vei-custo").value);
  dados.append("observacoes", document.getElementById("vei-observacoes").value.trim());
  const arquivo = document.getElementById("vei-foto").files[0];
  if (arquivo) dados.append("foto", arquivo);

  try {
    const resp = await fetch("/api/veiculos", { method: "POST", body: dados });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.erro || "Erro ao salvar veículo.");
    mostrarToast("Veículo cadastrado!");
    document.getElementById("modal-veiculo").classList.add("oculto");
    await carregarVeiculos();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

async function carregarReunioes() {
  const { json } = await api("/api/reunioes");
  estado.reunioes = itens(json);
  renderizarReunioes();
}

function renderizarResumoReunioes() {
  const hoje = new Date().toISOString().slice(0, 10);
  const proximas = estado.reunioes.filter((r) => r.data > hoje).length;
  const hojeCount = estado.reunioes.filter((r) => r.data === hoje).length;
  document.getElementById("reu-total").textContent = estado.reunioes.length;
  document.getElementById("reu-hoje").textContent = hojeCount;
  document.getElementById("reu-proximas").textContent = proximas;
}

const LEMBRETES_LABEL = {
  no_dia: "No dia",
  "1_dia": "1 dia antes",
  "2_dias": "2 dias antes",
  "1_semana": "1 semana antes",
};

function renderizarReunioes() {
  const container = document.getElementById("lista-reunioes");
  const vazio = document.getElementById("vazio-reunioes");
  container.innerHTML = "";

  const hoje = new Date().toISOString().slice(0, 10);
  const termo = (estado.buscaReunioes || "").toLowerCase();
  const lista = termo
    ? estado.reunioes.filter((r) =>
        (r.titulo + " " + (r.com_quem || "") + " " + (r.local || "") + " " + (r.observacoes || "")).toLowerCase().includes(termo)
      )
    : estado.reunioes;
  vazio.classList.toggle("oculto", lista.length > 0);
  renderizarResumoReunioes();

  lista.forEach((r) => {
    const passada = r.data < hoje;
    const ehHoje = r.data === hoje;
    const card = document.createElement("div");
    card.className = "cartao-reuniao" + (passada ? " passada" : "") + (ehHoje ? " hoje" : "");
    card.innerHTML = `
      <div class="reuniao-cabecalho">
        <div class="reuniao-data">
          <div class="reuniao-dia">${formatarDataPt(r.data).slice(0, 2)}</div>
          <div class="reuniao-mes">${mesCurto(r.data)}</div>
        </div>
        <div class="reuniao-info">
          <div class="reuniao-titulo">${escapeHtml(r.titulo)}</div>
          <div class="reuniao-sub">${r.com_quem ? "&#128101; " + escapeHtml(r.com_quem) : "&#10068; Sem participante"}</div>
        </div>
        <button class="btn-icon" data-id="${r.id}" title="Excluir reunião">&times;</button>
      </div>
      <div class="reuniao-corpo">
        <div class="reuniao-dados">
          ${r.hora ? `<div class="reuniao-dado"><div class="rotulo">Horário</div><div class="valor">${escapeHtml(r.hora)}</div></div>` : ""}
          ${r.local ? `<div class="reuniao-dado"><div class="rotulo">Local</div><div class="valor">${escapeHtml(r.local)}</div></div>` : ""}
          ${r.lembrete ? `<div class="reuniao-dado"><div class="rotulo">Lembrete</div><div class="valor">${LEMBRETES_LABEL[r.lembrete] || escapeHtml(r.lembrete)}</div></div>` : ""}
          <div class="reuniao-dado"><div class="rotulo">Status</div><div class="valor">${passada ? "Encerrada" : ehHoje ? "Hoje" : "Agendada"}</div></div>
        </div>
        ${r.observacoes ? `<div class="reuniao-obs">${escapeHtml(r.observacoes)}</div>` : ""}
      </div>
    `;
    container.appendChild(card);
  });

  container.querySelectorAll(".btn-icon").forEach((btn) => {
    btn.addEventListener("click", () => excluirReuniao(parseInt(btn.dataset.id, 10)));
  });
}

async function excluirReuniao(id) {
  const r = estado.reunioes.find((x) => x.id === id);
  if (!r) return;
  if (!(await confirmar(`Excluir a reunião "${r.titulo}"?`))) return;
  try {
    await api("/api/reunioes/" + id, { method: "DELETE" });
    mostrarToast("Reunião excluída.");
    await carregarReunioes();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

const formReuniao = document.getElementById("form-reuniao");

document.getElementById("btn-novo-reuniao").addEventListener("click", () => {
  formReuniao.reset();
  document.getElementById("reu-data").value = new Date().toISOString().slice(0, 10);
  document.getElementById("modal-reuniao").classList.remove("oculto");
});

formReuniao.addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = {
    titulo: document.getElementById("reu-titulo").value.trim(),
    data: document.getElementById("reu-data").value,
    hora: document.getElementById("reu-hora").value,
    com_quem: document.getElementById("reu-com-quem").value.trim(),
    local: document.getElementById("reu-local").value.trim(),
    lembrete: document.getElementById("reu-lembrete").value,
    observacoes: document.getElementById("reu-observacoes").value.trim(),
  };
  try {
    await api("/api/reunioes", { method: "POST", corpo: JSON.stringify(dados) });
    mostrarToast("Reunião agendada!");
    document.getElementById("modal-reuniao").classList.add("oculto");
    await carregarReunioes();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

async function carregarInvestimentos() {
  const { json } = await api("/api/investimentos");
  estado.investimentos = json;
  renderizarInvestimentos();
}

function renderizarResumoInvestimentos() {
  const ativos = estado.investimentos.filter((i) => i.status !== "encerrado");
  const investido = estado.investimentos.reduce((s, i) => s + Number(i.valor_investido || 0), 0);
  const atual = estado.investimentos.reduce((s, i) => s + Number(i.valor_atual || 0), 0);
  const rentabilidade = atual - investido;
  const pct = investido > 0 ? (rentabilidade / investido) * 100 : 0;

  document.getElementById("inv-investido").textContent = fmtMoeda.format(investido);
  document.getElementById("inv-atual").textContent = fmtMoeda.format(atual);
  const elRent = document.getElementById("inv-rentabilidade");
  elRent.textContent = fmtMoeda.format(rentabilidade);
  elRent.className = "cartao-valor " + (rentabilidade >= 0 ? "valor-positivo" : "valor-negativo");
  document.getElementById("inv-rentabilidade-pct").textContent = (rentabilidade >= 0 ? "+" : "") + fmtPct.format(pct) + "%";
  document.getElementById("inv-ativos").textContent = ativos.length;
}

function renderizarInvestimentos() {
  const container = document.getElementById("lista-investimentos");
  const vazio = document.getElementById("vazio-investimentos");
  container.innerHTML = "";

  const termo = (estado.buscaInvestimentos || "").toLowerCase();
  const nomeNegocio = (id) => {
    const n = estado.negocios.find((x) => x.id === id);
    return n ? n.nome : "";
  };
  let lista = termo
    ? estado.investimentos.filter((i) =>
        (i.nome + " " + (i.tipo || "") + " " + (i.plataforma || "") + " " + nomeNegocio(i.negocio_id)).toLowerCase().includes(termo)
      )
    : estado.investimentos;
  if (estado.filtroRelacao === "_invest_ativos") lista = lista.filter((i) => i.status !== "encerrado");
  vazio.classList.toggle("oculto", lista.length > 0);
  renderizarResumoInvestimentos();

  lista.forEach((i) => {
    const investido = Number(i.valor_investido || 0);
    const atual = Number(i.valor_atual || 0);
    const rent = atual - investido;
    const pct = investido > 0 ? (rent / investido) * 100 : 0;
    const encerrado = i.status === "encerrado";

    const card = document.createElement("div");
    card.className = "cartao-investimento" + (encerrado ? " inativo" : "");
    card.innerHTML = `
      <div class="investimento-topo">
        <span class="tag tag-${encerrado ? "alugado" : "proprio"}">${encerrado ? "Encerrado" : "Ativo"}</span>
        ${i.tipo ? `<span class="tag tag-segmento">${escapeHtml(i.tipo)}</span>` : ""}
      </div>
      <div class="investimento-nome">${escapeHtml(i.nome)}</div>
      ${i.plataforma ? `<div class="investimento-plataforma">&#127760; ${escapeHtml(i.plataforma)}</div>` : ""}
      ${i.negocio_id && nomeNegocio(i.negocio_id) ? `<div class="investimento-plataforma">&#127970; ${escapeHtml(nomeNegocio(i.negocio_id))}</div>` : ""}
      <div class="investimento-stats">
        <div class="negocio-stat">
          <div class="rotulo">Investido</div>
          <div class="valor">${fmtMoeda.format(investido)}</div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">Valor atual</div>
          <div class="valor">${fmtMoeda.format(atual)}</div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">Rentabilidade</div>
          <div class="valor ${rent >= 0 ? "valor-positivo" : "valor-negativo"}">
            ${(rent >= 0 ? "+" : "") + fmtPct.format(pct)}%
          </div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">Lucro/Prejuízo</div>
          <div class="valor ${rent >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(rent)}</div>
        </div>
      </div>
      <div class="investimento-rodape">
        <span class="info">Aplicado em: ${formatarDataPt(i.data_aplicacao)}</span>
        <div class="negocio-botoes">
          <button class="negocio-editar card-editar investimento-editar" data-id="${i.id}">Editar</button>
          <button class="negocio-excluir investimento-excluir" data-id="${i.id}">Excluir</button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });

  container.querySelectorAll(".investimento-editar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = estado.investimentos.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (i) abrirModalInvestimento(i);
    });
  });
  container.querySelectorAll(".investimento-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirInvestimento(parseInt(btn.dataset.id, 10)));
  });
}

async function excluirInvestimento(id) {
  const inv = estado.investimentos.find((i) => i.id === id);
  if (!inv) return;
  if (!(await confirmar(`Excluir o investimento "${inv.nome}"?`))) return;
  try {
    await api("/api/investimentos/" + id, { method: "DELETE" });
    mostrarToast("Investimento excluído.");
    await carregarInvestimentos();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

const formInvestimento = document.getElementById("form-investimento");
let editandoInvestimentoId = null;

function preencherSelectNegocioInvestimento(valorAtual) {
  const sel = document.getElementById("inv-negocio");
  sel.innerHTML = '<option value="">Nenhum (investimento geral)</option>';
  estado.negocios.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = n.nome;
    if (valorAtual && String(valorAtual) === String(n.id)) opt.selected = true;
    sel.appendChild(opt);
  });
}

function abrirModalInvestimento(inv) {
  formInvestimento.reset();
  document.querySelector('input[name="inv-status"][value="ativo"]').checked = true;
  editandoInvestimentoId = null;
  document.querySelector("#modal-investimento h3").textContent = "Novo investimento";
  preencherSelectNegocioInvestimento(inv ? inv.negocio_id : null);

  if (inv) {
    editandoInvestimentoId = inv.id;
    document.querySelector("#modal-investimento h3").textContent = "Editar investimento";
    document.getElementById("inv-nome").value = inv.nome || "";
    document.getElementById("inv-tipo").value = inv.tipo || "";
    document.getElementById("inv-plataforma").value = inv.plataforma || "";
    document.getElementById("inv-valor-investido").value =
      Number(inv.valor_investido) > 0 ? inv.valor_investido : "";
    document.getElementById("inv-valor-atual").value =
      Number(inv.valor_atual) > 0 ? inv.valor_atual : "";
    document.getElementById("inv-data").value = inv.data_aplicacao || "";
    const radioStatus = document.querySelector(`input[name="inv-status"][value="${inv.status === "encerrado" ? "encerrado" : "ativo"}"]`);
    if (radioStatus) radioStatus.checked = true;
    document.getElementById("inv-observacoes").value = inv.observacoes || "";
  }

  document.getElementById("modal-investimento").classList.remove("oculto");
}

document.getElementById("btn-novo-investimento").addEventListener("click", () => abrirModalInvestimento());

formInvestimento.addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = {
    nome: document.getElementById("inv-nome").value.trim(),
    tipo: document.getElementById("inv-tipo").value,
    plataforma: document.getElementById("inv-plataforma").value.trim(),
    valor_investido: document.getElementById("inv-valor-investido").value,
    valor_atual: document.getElementById("inv-valor-atual").value,
    data_aplicacao: document.getElementById("inv-data").value,
    status: document.querySelector('input[name="inv-status"]:checked').value,
    observacoes: document.getElementById("inv-observacoes").value.trim(),
    negocio_id: document.getElementById("inv-negocio").value || null,
  };
  try {
    const url = editandoInvestimentoId ? "/api/investimentos/" + editandoInvestimentoId : "/api/investimentos";
    await api(url, {
      method: editandoInvestimentoId ? "PUT" : "POST",
      corpo: JSON.stringify(dados),
    });
    mostrarToast(editandoInvestimentoId ? "Investimento atualizado!" : "Investimento cadastrado!");
    editandoInvestimentoId = null;
    document.getElementById("modal-investimento").classList.add("oculto");
    await carregarInvestimentos();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

async function carregarContatos() {
  const { json } = await api("/api/contatos");
  estado.contatos = itens(json);
  renderizarContatos();
}

function renderizarResumoContatos() {
  const contar = (relacao) => estado.contatos.filter((c) => c.relacao === relacao).length;
  document.getElementById("con-total").textContent = estado.contatos.length;
  document.getElementById("con-parceiros").textContent = contar("Parceiro");
  document.getElementById("con-clientes").textContent = contar("Cliente");
  document.getElementById("con-fornecedores").textContent = contar("Fornecedor");
}

const CORES_RELACAO = {
  Cliente: "receita",
  Fornecedor: "despesa",
  Parceiro: "digital",
  Investidor: "fisico",
  Mentor: "saldo",
  Indicação: "proprio",
  Outro: "alugado",
};

function renderizarContatos() {
  const container = document.getElementById("lista-contatos");
  const vazio = document.getElementById("vazio-contatos");
  container.innerHTML = "";

  const termo = (estado.buscaContatos || "").toLowerCase();
  let lista = termo
    ? estado.contatos.filter((c) =>
        (c.nome + " " + (c.empresa || "") + " " + (c.cidade || "") + " " + (c.observacoes || "")).toLowerCase().includes(termo)
      )
    : estado.contatos;
  if (estado.filtroRelacao && estado.filtroRelacao !== "_invest_ativos") {
    lista = lista.filter((c) => c.relacao === estado.filtroRelacao);
  }
  vazio.classList.toggle("oculto", lista.length > 0);
  renderizarResumoContatos();

  lista.forEach((c) => {
    const inicial = c.nome.charAt(0).toUpperCase();
    const card = document.createElement("div");
    card.className = "cartao-contato";
    card.innerHTML = `
      <div class="contato-cabecalho">
        ${c.foto
          ? `<img class="contato-avatar contato-foto-img" src="/fotos/${encodeURIComponent(c.foto)}" alt="Foto de ${escapeHtml(c.nome)}">`
          : `<div class="contato-avatar">${escapeHtml(inicial)}</div>`}
        <div class="contato-identidade">
          <div class="contato-nome">${escapeHtml(c.nome)}</div>
          <div class="contato-relacao">
            <span class="tag tag-${CORES_RELACAO[c.relacao] || "alugado"}">${c.relacao ? escapeHtml(c.relacao) : "Contato"}</span>
            ${c.empresa ? `<span class="contato-empresa">${escapeHtml(c.empresa)}</span>` : ""}
          </div>
        </div>
      </div>
      <div class="contato-infos">
        <div class="negocio-info">
          <span class="negocio-info-icone">&#9742;</span>
          <span>${c.telefone ? escapeHtml(c.telefone) : '<span class="texto-mutado">Sem telefone</span>'}</span>
        </div>
        <div class="negocio-info">
          <span class="negocio-info-icone">&#128231;</span>
          <span>${c.email ? escapeHtml(c.email) : '<span class="texto-mutado">Sem e-mail</span>'}</span>
        </div>
        ${c.rede_social ? `<div class="negocio-info"><span class="negocio-info-icone">&#127760;</span><span>${escapeHtml(c.rede_social)}</span></div>` : ""}
        ${c.cidade ? `<div class="negocio-info"><span class="negocio-info-icone">&#128205;</span><span>${escapeHtml(c.cidade)}</span></div>` : ""}
      </div>
      ${c.observacoes ? `<div class="contato-obs">${escapeHtml(c.observacoes)}</div>` : ""}
      <div class="contato-rodape">
        <span class="info">${formatarDataPt(c.criado_em.split(" ")[0])}</span>
        <div class="negocio-botoes">
          <button class="negocio-detalhar contato-dossie" data-id="${c.id}">Dossiê</button>
          <button class="negocio-editar card-editar contato-editar" data-id="${c.id}">Editar</button>
          <button class="negocio-excluir contato-excluir" data-id="${c.id}">Excluir</button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });

  container.querySelectorAll(".contato-editar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = estado.contatos.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (c) abrirModalContato(c);
    });
  });
  container.querySelectorAll(".contato-dossie").forEach((btn) => {
    btn.addEventListener("click", () => abrirDossieContato(parseInt(btn.dataset.id, 10)));
  });
  container.querySelectorAll(".contato-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirContato(parseInt(btn.dataset.id, 10)));
  });
}

async function excluirContato(id) {
  const contato = estado.contatos.find((c) => c.id === id);
  if (!contato) return;
  if (!(await confirmar(`Remover "${contato.nome}" da sua rede de contatos?`))) return;
  try {
    await api("/api/contatos/" + id, { method: "DELETE" });
    mostrarToast("Contato removido.");
    await carregarContatos();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

const formContato = document.getElementById("form-contato");
const previewFotoContato = document.getElementById("foto-preview-contato");
let editandoContatoId = null;

function abrirModalContato(contato) {
  formContato.reset();
  previewFotoContato.innerHTML = `
    <div class="avatar-grande">&#128100;</div>
    <button type="button" class="btn btn-secundario btn-foto" id="btn-selecionar-foto-contato">Escolher foto</button>
    <input type="file" id="con-foto" accept="image/*" class="oculto">
    <span class="foto-nome" id="foto-nome-contato"></span>
  `;
  document.getElementById("btn-selecionar-foto-contato").addEventListener("click", () => {
    document.getElementById("con-foto").click();
  });
  document.getElementById("con-foto").addEventListener("change", (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    document.getElementById("foto-nome-contato").textContent = arquivo.name;
    const leitor = new FileReader();
    leitor.onload = (ev) => {
      const avatar = previewFotoContato.querySelector(".avatar-grande");
      avatar.innerHTML = `<img src="${ev.target.result}" alt="Pré-visualização">`;
    };
    leitor.readAsDataURL(arquivo);
  });

  editandoContatoId = null;
  document.querySelector("#modal-contato h3").textContent = "Novo contato";

  if (contato) {
    editandoContatoId = contato.id;
    document.querySelector("#modal-contato h3").textContent = "Editar contato";
    document.getElementById("con-nome").value = contato.nome || "";
    document.getElementById("con-relacao").value = contato.relacao || "";
    document.getElementById("con-empresa").value = contato.empresa || "";
    document.getElementById("con-telefone").value = contato.telefone || "";
    document.getElementById("con-email").value = contato.email || "";
    document.getElementById("con-rede-social").value = contato.rede_social || "";
    document.getElementById("con-cidade").value = contato.cidade || "";
    document.getElementById("con-observacoes").value = contato.observacoes || "";
    if (contato.foto) {
      const avatar = previewFotoContato.querySelector(".avatar-grande");
      avatar.innerHTML = `<img src="/fotos/${encodeURIComponent(contato.foto)}?t=${Date.now()}" alt="Foto atual">`;
    }
  }

  document.getElementById("modal-contato").classList.remove("oculto");
}

document.getElementById("btn-novo-contato").addEventListener("click", () => abrirModalContato());

formContato.addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = new FormData();
  dados.append("nome", document.getElementById("con-nome").value.trim());
  dados.append("relacao", document.getElementById("con-relacao").value);
  dados.append("empresa", document.getElementById("con-empresa").value.trim());
  dados.append("telefone", document.getElementById("con-telefone").value.trim());
  dados.append("email", document.getElementById("con-email").value.trim());
  dados.append("rede_social", document.getElementById("con-rede-social").value.trim());
  dados.append("cidade", document.getElementById("con-cidade").value.trim());
  dados.append("observacoes", document.getElementById("con-observacoes").value.trim());
  const arquivo = document.getElementById("con-foto").files[0];
  if (arquivo) dados.append("foto", arquivo);
  try {
    const url = editandoContatoId ? "/api/contatos/" + editandoContatoId : "/api/contatos";
    const resp = await fetch(url, { method: editandoContatoId ? "PUT" : "POST", body: dados });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.erro || "Erro ao salvar contato.");
    mostrarToast(editandoContatoId ? "Contato atualizado!" : "Contato adicionado à sua rede!");
    editandoContatoId = null;
    document.getElementById("modal-contato").classList.add("oculto");
    await carregarTudo();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

const CORES_MAPA = {
  eu: "#6366f1",
  digital: "#10b981",
  fisico: "#3b82f6",
  contato: "#8b5cf6",
  investimento: "#f59e0b",
  funcionario: "#06b6d4",
  veiculo: "#64748b",
  cripto: "#f7931a",
  canal: "#ff0000",
};

const ICONES_MAPA = {
  digital: "\u{1F4BB}",
  fisico: "\u{1F3EA}",
  contato: "\u{1F464}",
  investimento: "\u{1F4C8}",
  funcionario: "\u{1F4BC}",
  veiculo: "\u{1F697}",
  cripto: "₿",
  canal: "\u{1F4FA}",
};

const mapaImagens = {};

function corCluster(nome) {
  let h = 0;
  for (let i = 0; i < nome.length; i++) {
    h = (h * 31 + nome.charCodeAt(i)) % 360;
  }
  return h;
}

function imagemDoNo(n) {
  const foto = n.dados && (n.dados.foto || n.dados.logo);
  if (!foto) return null;
  const url = "/fotos/" + encodeURIComponent(foto);
  let img = mapaImagens[url];
  if (!img) {
    img = new Image();
    img.src = url;
    mapaImagens[url] = img;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const mapa = {
  nos: [],
  ligacoes: [],
  arrastando: null,
  pan: null,
  hover: null,
  selecionado: null,
  zoom: 1,
  tx: 0,
  ty: 0,
  rodando: false,
  moveu: false,
  focoId: null,
  matches: [],
  matchIdx: 0,
};

const canvasMapa = document.getElementById("mapa-canvas");
const ctxMapa = canvasMapa.getContext("2d");

function chk(id) {
  const el = document.getElementById(id);
  return el ? el.checked : true;
}

function construirMapa() {
  const antigos = {};
  mapa.nos.forEach((n) => (antigos[n.id] = n));

  const nomeUsuario = document.getElementById("usuario-nome").textContent || "Você";
  const nos = [{ id: "__eu", tipo: "eu", rotulo: nomeUsuario, dados: null }];
  const ligacoes = [];

  const adicionar = (id, tipo, rotulo, dados) => {
    nos.push({ id, tipo, rotulo, dados });
    ligacoes.push(["__eu", id]);
  };

  if (chk("chk-map-negocios")) {
    estado.negocios.forEach((n) => adicionar("neg" + n.id, n.tipo === "digital" ? "digital" : "fisico", n.nome, n));
  }
  if (chk("chk-map-contatos")) {
    estado.contatos.forEach((c) => adicionar("con" + c.id, "contato", c.nome, c));
  }
  if (chk("chk-map-investimentos")) {
    estado.investimentos.forEach((i) => adicionar("inv" + i.id, "investimento", i.nome, i));
  }
  if (chk("chk-map-funcionarios")) {
    estado.funcionarios.forEach((f) => adicionar("fun" + f.id, "funcionario", f.nome, f));
  }
  if (chk("chk-map-veiculos")) {
    estado.veiculos.forEach((v) => adicionar("vei" + v.id, "veiculo", v.modelo, v));
  }
  if (chk("chk-map-cripto")) {
    estado.cripto.forEach((c) => adicionar("cri" + c.id, "cripto", c.moeda, c));
    estado.rigs.forEach((r) => adicionar("rig" + r.id, "cripto", "⛏ " + r.nome, r));
  }
  if (chk("chk-map-canais")) {
    estado.canais.forEach((c) => adicionar("can" + c.id, "canal", c.nome, c));
  }

  nos.forEach((n, idx) => {
    const velho = antigos[n.id];
    if (velho) {
      n.x = velho.x;
      n.y = velho.y;
      n.vx = 0;
      n.vy = 0;
    } else {
      const ang = (idx / nos.length) * Math.PI * 2 + Math.random();
      const raio = 180 + Math.random() * 120;
      n.x = Math.cos(ang) * raio;
      n.y = Math.sin(ang) * raio;
      n.vx = 0;
      n.vy = 0;
    }
    n.r = raioNo(n);
  });

  mapa.nos = nos;
  mapa.ligacoes = ligacoes;

  const prefixoParaId = (pref, eid) => pref + eid;
  const tiposPrefixos = { negocio: "neg", contato: "con", investimento: "inv", funcionario: "fun", veiculo: "vei" };
  mapa.edgesVinc = [];
  estado.vinculos.forEach((v) => {
    const idA = prefixoParaId(tiposPrefixos[v.entidade_a_tipo], v.entidade_a_id);
    const idB = prefixoParaId(tiposPrefixos[v.entidade_b_tipo], v.entidade_b_id);
    const a = nos.find((n) => n.id === idA);
    const b = nos.find((n) => n.id === idB);
    if (a && b) mapa.edgesVinc.push({ vinc: v, a, b });
  });

  const contagemSeg = {};
  estado.negocios.forEach((n) => {
    const seg = (n.segmento || "").trim();
    if (!seg) return;
    (contagemSeg[seg] = contagemSeg[seg] || []).push("neg" + n.id);
  });
  mapa.clusters = Object.entries(contagemSeg)
    .filter(([, ids]) => ids.length >= 2)
    .map(([segmento, ids]) => ({ segmento, ids }));

  const temConteudo = nos.length > 1;
  document.getElementById("mapa-vazio").classList.toggle("oculto", temConteudo);

  const info = document.getElementById("mapa-info");
  if (mapa.selecionado && !nos.find((n) => n.id === mapa.selecionado.id)) {
    mapa.selecionado = null;
    info.classList.add("oculto");
  }

  if (!mapa.rodando && document.getElementById("aba-mapa").classList.contains("ativa")) {
    lacoMapa();
  }
}

function raioNo(n) {
  if (n.tipo === "eu") return 28;

  let r = 15;

  if (n.tipo === "digital" || n.tipo === "fisico") {
    const receitas = Number((n.dados && n.dados.total_receitas) || 0);
    const resultado =
      Number((n.dados && n.dados.total_receitas) || 0) -
      Number((n.dados && n.dados.total_despesas) || 0);
    if (receitas > 0) r += Math.min(13, Math.sqrt(receitas) / 35);
    else r -= 2;
    if (resultado > 0) r += 1.5;
    if (n.dados && n.dados.status === "inativo") r *= 0.85;
  }

  if (n.tipo === "investimento") {
    const inv = Number((n.dados && n.dados.valor_investido) || 0);
    r += Math.min(11, Math.sqrt(Math.max(inv, 0)) / 45);
  }

  if (n.tipo === "contato") {
    const contratos = estado.vinculos
      .filter(
        (v) =>
          (v.entidade_a_tipo === "contato" && v.entidade_a_id === n.dados.id) ||
          (v.entidade_b_tipo === "contato" && v.entidade_b_id === n.dados.id)
      )
      .reduce((s, v) => s + Number(v.valor || 0), 0);
    if (contratos > 0) r += Math.min(9, Math.sqrt(contratos) / 55);
  }

  return Math.max(r, 11);
}

function lacoMapa() {
  if (mapa.rodando) return;
  mapa.rodando = true;
  passoMapa();
}

function pararMapa() {
  mapa.rodando = false;
}

function fisicaMapa() {
  const nos = mapa.nos;

  for (let i = 0; i < nos.length; i++) {
    for (let j = i + 1; j < nos.length; j++) {
      const a = nos[i];
      const b = nos[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 100) d2 = 100;
      const d = Math.sqrt(d2);
      const forca = 90000 / d2;
      const fx = (dx / d) * forca;
      const fy = (dy / d) * forca;
      a.vx -= fx;
      a.vy -= fy;
      b.vx += fx;
      b.vy += fy;
    }
  }

  mapa.ligacoes.forEach(([ida, idb]) => {
    const a = nos.find((n) => n.id === ida);
    const b = nos.find((n) => n.id === idb);
    if (!a || !b || a === mapa.arrastando || b === mapa.arrastando) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const forca = (d - 170) * 0.015;
    const fx = (dx / d) * forca;
    const fy = (dy / d) * forca;
    a.vx += fx;
    a.vy += fy;
    b.vx -= fx;
    b.vy -= fy;
  });

  if (mapa.edgesVinc) {
    mapa.edgesVinc.forEach(({ a, b }) => {
      if (a === mapa.arrastando || b === mapa.arrastando) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const forca = (d - 230) * 0.012;
      const fx = (dx / d) * forca;
      const fy = (dy / d) * forca;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    });
  }

  (mapa.clusters || []).forEach((c) => {
    const membros = c.ids.map((id) => nos.find((n) => n.id === id)).filter(Boolean);
    if (membros.length < 2) return;
    const cx = membros.reduce((s, m) => s + m.x, 0) / membros.length;
    const cy = membros.reduce((s, m) => s + m.y, 0) / membros.length;
    membros.forEach((m) => {
      if (m === mapa.arrastando) return;
      m.vx += (cx - m.x) * 0.008;
      m.vy += (cy - m.y) * 0.008;
    });
  });

  nos.forEach((n) => {
    if (n === mapa.arrastando) return;
    n.vx -= n.x * 0.004;
    n.vy -= n.y * 0.004;
    n.vx *= 0.85;
    n.vy *= 0.85;
    const v = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
    if (v > 14) {
      n.vx = (n.vx / v) * 14;
      n.vy = (n.vy / v) * 14;
    }
    n.x += n.vx;
    n.y += n.vy;
  });
}

function redimensionarCanvas() {
  const pai = canvasMapa.parentElement;
  const largura = pai.clientWidth;
  const altura = Math.max(pai.clientHeight, 480);
  const dpr = window.devicePixelRatio || 1;
  if (canvasMapa.width !== largura * dpr || canvasMapa.height !== altura * dpr) {
    canvasMapa.width = largura * dpr;
    canvasMapa.height = altura * dpr;
    canvasMapa.style.width = largura + "px";
    canvasMapa.style.height = altura + "px";
  }
  return { largura, altura, dpr };
}

function passoMapa() {
  if (!mapa.rodando) return;
  const abaAtiva = document.getElementById("aba-mapa").classList.contains("ativa");

  if (abaAtiva) {
    const { largura, altura, dpr } = redimensionarCanvas();
    if (mapa.nos.length > 0) fisicaMapa();

    ctxMapa.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctxMapa.clearRect(0, 0, largura, altura);

    ctxMapa.save();
    ctxMapa.translate(mapa.tx, mapa.ty);
    ctxMapa.scale(mapa.zoom, mapa.zoom);

    const focoNo = mapa.focoId
      ? mapa.nos.find((n) => n.id === mapa.focoId)
      : null;
    const vizinhos = new Set();
    if (focoNo) {
      mapa.ligacoes.forEach(([ida, idb]) => {
        if (ida === focoNo.id) vizinhos.add(idb);
        if (idb === focoNo.id) vizinhos.add(ida);
      });
      (mapa.edgesVinc || []).forEach(({ a, b }) => {
        if (a === focoNo) vizinhos.add(b.id);
        if (b === focoNo) vizinhos.add(a.id);
      });
    }

    (mapa.clusters || []).forEach((c) => {
      const membros = c.ids.map((id) => mapa.nos.find((n) => n.id === id)).filter(Boolean);
      if (membros.length < 2) return;
      const cx = membros.reduce((s, m) => s + m.x, 0) / membros.length;
      const cy = membros.reduce((s, m) => s + m.y, 0) / membros.length;
      const raio =
        Math.max(
          ...membros.map((m) =>
            Math.sqrt((m.x - cx) ** 2 + (m.y - cy) ** 2) + m.r
          )
        ) + 30;
      const h = corCluster(c.segmento);
      ctxMapa.globalAlpha =
        focoNo && !c.ids.includes(focoNo.id) ? 0.1 : 1;
      ctxMapa.beginPath();
      ctxMapa.arc(cx, cy, raio, 0, Math.PI * 2);
      ctxMapa.fillStyle = `hsla(${h}, 70%, 55%, 0.06)`;
      ctxMapa.fill();
      ctxMapa.setLineDash([5, 6]);
      ctxMapa.strokeStyle = `hsla(${h}, 65%, 55%, 0.35)`;
      ctxMapa.lineWidth = 1.5;
      ctxMapa.stroke();
      ctxMapa.setLineDash([]);
      ctxMapa.fillStyle = `hsla(${h}, 55%, 40%, 0.8)`;
      ctxMapa.font = "700 11px Inter, sans-serif";
      ctxMapa.textAlign = "center";
      ctxMapa.textBaseline = "bottom";
      ctxMapa.fillText(c.segmento.toUpperCase(), cx, cy - raio - 6);
      ctxMapa.globalAlpha = 1;
    });

    mapa.ligacoes.forEach(([ida, idb]) => {
      const a = mapa.nos.find((n) => n.id === ida);
      const b = mapa.nos.find((n) => n.id === idb);
      if (!a || !b) return;
      const destaque =
        mapa.selecionado && (a === mapa.selecionado || b === mapa.selecionado);
      ctxMapa.globalAlpha =
        focoNo && !(ida === focoNo.id || idb === focoNo.id) ? 0.06 : 1;
      ctxMapa.strokeStyle = destaque ? "rgba(99,102,241,0.85)" : "rgba(100,116,139,0.30)";
      ctxMapa.lineWidth = destaque ? 2.5 : 1.4;
      ctxMapa.beginPath();
      ctxMapa.moveTo(a.x, a.y);
      ctxMapa.lineTo(b.x, b.y);
      ctxMapa.stroke();
      ctxMapa.globalAlpha = 1;
    });

    (mapa.edgesVinc || []).forEach(({ vinc, a, b }, idxEdge) => {
      const destaque =
        mapa.selecionado && (a === mapa.selecionado || b === mapa.selecionado);
      const noFoco = focoNo && a !== focoNo && b !== focoNo;
      const cor = CORES_RELACAO_MAPA[vinc.relacao] || "#94a3b8";
      const valor = Number(vinc.valor || 0);
      const espessura = valor > 0 ? Math.min(8, 2 + Math.sqrt(valor) / 40) : 2;
      ctxMapa.globalAlpha = noFoco ? 0.06 : destaque ? 1 : 0.65;

      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const pontaX = b.x - Math.cos(ang) * (b.r + 3);
      const pontaY = b.y - Math.sin(ang) * (b.r + 3);
      const inicioX = a.x + Math.cos(ang) * (a.r + 3);
      const inicioY = a.y + Math.sin(ang) * (a.r + 3);

      ctxMapa.strokeStyle = cor;
      ctxMapa.lineWidth = espessura;
      ctxMapa.setLineDash([7, 5]);
      ctxMapa.lineCap = "round";
      ctxMapa.beginPath();
      ctxMapa.moveTo(inicioX, inicioY);
      ctxMapa.lineTo(pontaX, pontaY);
      ctxMapa.stroke();
      ctxMapa.setLineDash([]);

      const tam = 8 + espessura * 1.5;
      ctxMapa.beginPath();
      ctxMapa.moveTo(pontaX, pontaY);
      ctxMapa.lineTo(
        pontaX - Math.cos(ang - 0.45) * tam,
        pontaY - Math.sin(ang - 0.45) * tam
      );
      ctxMapa.lineTo(
        pontaX - Math.cos(ang + 0.45) * tam,
        pontaY - Math.sin(ang + 0.45) * tam
      );
      ctxMapa.closePath();
      ctxMapa.fillStyle = cor;
      ctxMapa.fill();

      if (valor > 0 && mapa.zoom >= 0.4) {
        const qtdParticulas = Math.min(6, 1 + Math.floor(Math.sqrt(valor) / 70));
        const agora = performance.now();
        ctxMapa.shadowColor = cor;
        ctxMapa.shadowBlur = 7;
        for (let k = 0; k < qtdParticulas; k++) {
          const t =
            ((agora * 0.00022 + idxEdge * 0.37) % 1 + k / qtdParticulas) % 1;
          const px = inicioX + (pontaX - inicioX) * t;
          const py = inicioY + (pontaY - inicioY) * t;
          const pulso = 0.75 + 0.25 * Math.sin(agora * 0.006 + k * 2.1);
          ctxMapa.globalAlpha = noFoco
            ? 0.06 * pulso
            : (destaque ? 0.95 : 0.8) * pulso;
          ctxMapa.fillStyle = cor;
          ctxMapa.beginPath();
          ctxMapa.arc(px, py, 2.2 + espessura * 0.3, 0, Math.PI * 2);
          ctxMapa.fill();
        }
        ctxMapa.shadowBlur = 0;
        ctxMapa.globalAlpha = destaque ? 1 : 0.65;
      }

      if (mapa.zoom >= 0.55 || destaque) {
        let rot = (vinc.relacao || "vínculo").replace(/^É /, "");
        if (valor > 0) rot += " · " + fmtMoeda.format(valor);
        ctxMapa.font = "600 11px Inter, sans-serif";
        const larguraTexto = ctxMapa.measureText(rot).width;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        ctxMapa.fillStyle = "rgba(255,255,255,0.92)";
        ctxMapa.strokeStyle = cor;
        ctxMapa.lineWidth = 1;
        ctxMapa.beginPath();
        if (ctxMapa.roundRect) {
          ctxMapa.roundRect(mx - larguraTexto / 2 - 6, my - 10, larguraTexto + 12, 20, 10);
        } else {
          ctxMapa.rect(mx - larguraTexto / 2 - 6, my - 10, larguraTexto + 12, 20);
        }
        ctxMapa.fill();
        ctxMapa.stroke();
        ctxMapa.fillStyle = cor;
        ctxMapa.textAlign = "center";
        ctxMapa.textBaseline = "middle";
        ctxMapa.fillText(rot, mx, my + 0.5);
      }
      ctxMapa.globalAlpha = 1;
    });

    mapa.nos.forEach((n) => {
      const cor = CORES_MAPA[n.tipo] || "#94a3b8";
      const ehSel = n === mapa.selecionado;
      const ehHover = n === mapa.hover;
      const atenuado = focoNo && n !== focoNo && !vizinhos.has(n.id);
      ctxMapa.globalAlpha = atenuado ? 0.13 : 1;

      if (ehSel || ehHover) {
        ctxMapa.beginPath();
        ctxMapa.arc(n.x, n.y, n.r + 5, 0, Math.PI * 2);
        ctxMapa.fillStyle = "rgba(99,102,241,0.18)";
        ctxMapa.fill();
      }

      if (n === focoNo) {
        ctxMapa.beginPath();
        ctxMapa.arc(n.x, n.y, n.r + 10, 0, Math.PI * 2);
        ctxMapa.strokeStyle = "#4f46e5";
        ctxMapa.lineWidth = 2;
        ctxMapa.setLineDash([4, 4]);
        ctxMapa.stroke();
        ctxMapa.setLineDash([]);
      }

      ctxMapa.beginPath();
      ctxMapa.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctxMapa.fillStyle = cor;
      ctxMapa.fill();
      if (!imagemDoNo(n)) {
        ctxMapa.lineWidth = ehSel ? 3 : 2;
        ctxMapa.strokeStyle = ehSel ? "#4f46e5" : "#ffffff";
        ctxMapa.stroke();
      }

      const img = imagemDoNo(n);
      if (img) {
        ctxMapa.save();
        ctxMapa.beginPath();
        ctxMapa.arc(n.x, n.y, n.r - 1.5, 0, Math.PI * 2);
        ctxMapa.clip();
        const proporcao = Math.max((n.r * 2) / img.naturalWidth, (n.r * 2) / img.naturalHeight);
        const w = img.naturalWidth * proporcao;
        const h = img.naturalHeight * proporcao;
        ctxMapa.drawImage(img, n.x - w / 2, n.y - h / 2, w, h);
        ctxMapa.restore();
        ctxMapa.lineWidth = ehSel ? 3 : 2;
        ctxMapa.strokeStyle = ehSel ? "#4f46e5" : "#ffffff";
        ctxMapa.beginPath();
        ctxMapa.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctxMapa.stroke();
      } else if (n.tipo === "eu") {
        ctxMapa.fillStyle = "#ffffff";
        ctxMapa.font = "700 " + Math.round(n.r * 0.55) + "px Inter, sans-serif";
        ctxMapa.textAlign = "center";
        ctxMapa.textBaseline = "middle";
        ctxMapa.fillText(n.rotulo.charAt(0).toUpperCase(), n.x, n.y + 1);
      } else {
        ctxMapa.font = Math.round(n.r * 1.05) + "px serif";
        ctxMapa.textAlign = "center";
        ctxMapa.textBaseline = "middle";
        ctxMapa.fillText(ICONES_MAPA[n.tipo] || "\u{1F4C1}", n.x, n.y + 1);
      }

      ctxMapa.fillStyle = atenuado ? "#94a3b8" : "#334155";
      ctxMapa.font = "600 12px Inter, sans-serif";
      ctxMapa.textAlign = "center";
      ctxMapa.textBaseline = "top";
      let rotulo = n.rotulo || "";
      if (rotulo.length > 20) rotulo = rotulo.slice(0, 18) + "…";
      ctxMapa.fillText(rotulo, n.x, n.y + n.r + 5);
      ctxMapa.globalAlpha = 1;
    });

    ctxMapa.restore();
  }

  requestAnimationFrame(passoMapa);
}

function coordenadaEvento(e) {
  const rect = canvasMapa.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) - mapa.tx) / mapa.zoom,
    y: ((e.clientY - rect.top) - mapa.ty) / mapa.zoom,
    telaX: e.clientX - rect.left,
    telaY: e.clientY - rect.top,
  };
}

function noEm(x, y) {
  for (let i = mapa.nos.length - 1; i >= 0; i--) {
    const n = mapa.nos[i];
    const dx = x - n.x;
    const dy = y - n.y;
    if (dx * dx + dy * dy <= (n.r + 6) * (n.r + 6)) return n;
  }
  return null;
}

canvasMapa.addEventListener("mousedown", (e) => {
  const p = coordenadaEvento(e);
  const no = noEm(p.x, p.y);
  mapa.moveu = false;
  if (no) {
    mapa.arrastando = no;
  } else {
    mapa.pan = { telaX: p.telaX, telaY: p.telaY, tx: mapa.tx, ty: mapa.ty };
  }
});

window.addEventListener("mousemove", (e) => {
  const p = coordenadaEvento(e);

  if (mapa.arrastando) {
    const dx = p.telaX;
    const dy = p.telaY;
    if (Math.abs(dx) >= 0) {
      mapa.arrastando.x = p.x;
      mapa.arrastando.y = p.y;
      mapa.arrastando.vx = 0;
      mapa.arrastando.vy = 0;
      mapa.moveu = true;
    }
    return;
  }

  if (mapa.pan) {
    mapa.tx = mapa.pan.tx + (p.telaX - mapa.pan.telaX);
    mapa.ty = mapa.pan.ty + (p.telaY - mapa.pan.telaY);
    if (Math.abs(p.telaX - mapa.pan.telaX) > 3 || Math.abs(p.telaY - mapa.pan.telaY) > 3) mapa.moveu = true;
    return;
  }

  if (document.getElementById("aba-mapa").classList.contains("ativa")) {
    mapa.hover = noEm(p.x, p.y);
    canvasMapa.style.cursor = mapa.hover ? "pointer" : "grab";
  }
});

window.addEventListener("mouseup", () => {
  if (mapa.arrastando && !mapa.moveu) {
    selecionarNo(mapa.arrastando);
  }
  mapa.arrastando = null;
  mapa.pan = null;
});

canvasMapa.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvasMapa.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const fator = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  const novoZoom = Math.min(3, Math.max(0.35, mapa.zoom * fator));
  mapa.tx = mx - (mx - mapa.tx) * (novoZoom / mapa.zoom);
  mapa.ty = my - (my - mapa.ty) * (novoZoom / mapa.zoom);
  mapa.zoom = novoZoom;
}, { passive: false });

function truncar(t, max) {
  t = t || "";
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

function linhaInfo(rotulo, valor) {
  return `<div class="detalhe-info"><span class="rotulo">${rotulo}</span><span class="valor">${escapeHtml(valor)}</span></div>`;
}

function selecionarNo(no) {
  mapa.selecionado = no;
  const d = no.dados;
  let titulo = no.rotulo;
  let infos = [];
  let extra = "";

  if (no.tipo === "eu") {
    infos.push(["Nome", d || no.rotulo]);
    titulo = "Sua central";
    infos = [["Papel", "Centro da rede"], ["Negócios", String(estado.negocios.length)], ["Contatos", String(estado.contatos.length)], ["Investimentos", String(estado.investimentos.length)], ["Funcionários", String(estado.funcionarios.length)], ["Veículos", String(estado.veiculos.length)], ["Cripto (ativos + rigs)", String(estado.cripto.length + estado.rigs.length)], ["Canais & Lives", String(estado.canais.length)]];
  } else if (no.tipo === "digital" || no.tipo === "fisico") {
    const resultado = Number(d.total_receitas || 0) - Number(d.total_despesas || 0);
    infos = [
      ["Tipo", TIPOS_LABEL[d.tipo]],
      ["Status", d.status !== "inativo" ? "Ativo" : "Inativo"],
      ["Segmento", d.segmento || "—"],
      ["E-mail", d.email || "—"],
      ["Telefone", d.telefone || "—"],
      ["Receitas", fmtMoeda.format(Number(d.total_receitas || 0))],
      ["Despesas", fmtMoeda.format(Number(d.total_despesas || 0))],
      ["Resultado", fmtMoeda.format(resultado)],
    ];
  } else if (no.tipo === "contato") {
    infos = [
      ["Relação", d.relacao || "—"],
      ["Empresa", d.empresa || "—"],
      ["Telefone", d.telefone || "—"],
      ["E-mail", d.email || "—"],
      ["Rede social", d.rede_social || "—"],
      ["Cidade", d.cidade || "—"],
    ];
    extra = d.observacoes ? `<div class="detalhe-descricao"><strong>Observações:</strong> ${escapeHtml(d.observacoes)}</div>` : "";
  } else if (no.tipo === "investimento") {
    const investido = Number(d.valor_investido || 0);
    const atual = Number(d.valor_atual || 0);
    const rent = atual - investido;
    const pct = investido > 0 ? (rent / investido) * 100 : 0;
    infos = [
      ["Tipo", d.tipo || "—"],
      ["Plataforma", d.plataforma || "—"],
      ["Status", d.status === "encerrado" ? "Encerrado" : "Ativo"],
      ["Investido", fmtMoeda.format(investido)],
      ["Valor atual", fmtMoeda.format(atual)],
      ["Rentabilidade", `${rent >= 0 ? "+" : ""}${fmtPct.format(pct)}% (${fmtMoeda.format(rent)})`],
      ["Aplicado em", formatarDataPt(d.data_aplicacao)],
    ];
    extra = d.observacoes ? `<div class="detalhe-descricao"><strong>Observações:</strong> ${escapeHtml(d.observacoes)}</div>` : "";
  } else if (no.tipo === "funcionario") {
    infos = [
      ["Função", d.funcao || "—"],
      ["Admissão", formatarDataPt(d.data_admissao)],
      ["Salário", Number(d.salario) > 0 ? fmtMoeda.format(d.salario) : "—"],
      ["Pontos registrados", String(d.qtd_pontos || 0)],
    ];
  } else if (no.tipo === "veiculo") {
    infos = [
      ["Tipo", d.tipo_veiculo || "—"],
      ["Placa", d.placa || "—"],
      ["Ano", d.ano ? String(d.ano) : "—"],
      ["Propriedade", d.propriedade === "proprio" ? "Próprio" : "Alugado"],
      ["Custo/mês", Number(d.custo) > 0 ? fmtMoeda.format(d.custo) : "—"],
    ];
  } else if (no.tipo === "cripto") {
    if (d.quantidade !== undefined) {
      const investido = Number(d.quantidade || 0) * Number(d.preco_medio || 0);
      const atual = Number(d.quantidade || 0) * Number(d.preco_atual || 0);
      infos = [
        ["Quantidade", String(d.quantidade ?? "—")],
        ["Preço médio", Number(d.preco_medio) > 0 ? fmtMoeda.format(d.preco_medio) : "—"],
        ["Preço atual", Number(d.preco_atual) > 0 ? fmtMoeda.format(d.preco_atual) : "—"],
        ["Valor total", fmtMoeda.format(atual)],
        ["Lucro", fmtMoeda.format(atual - investido)],
        ["Corretora", d.corretora || "—"],
      ];
    } else {
      const receitaDia = Number(d.producao_dia || 0) * Number(d.preco_moeda || 0);
      const custoDia = (Number(d.potencia_w || 0) / 1000) * 24 * Number(d.tarifa_kwh || 0);
      infos = [
        ["Moeda", d.moeda || "—"],
        ["Hashrate", (d.hashrate || "—") + (d.hashrate_unidade ? " " + d.hashrate_unidade : "")],
        ["Consumo", Number(d.potencia_w) > 0 ? d.potencia_w + " W" : "—"],
        ["Receita/dia", fmtMoeda.format(receitaDia)],
        ["Custo energia/dia", fmtMoeda.format(custoDia)],
        ["Lucro/dia", fmtMoeda.format(receitaDia - custoDia)],
      ];
      titulo = "⛏ " + titulo.replace(/^⛏ /, "");
    }
    extra = d.observacoes ? `<div class="detalhe-descricao"><strong>Observações:</strong> ${escapeHtml(d.observacoes)}</div>` : "";
  } else if (no.tipo === "canal") {
    infos = [
      ["Plataforma", d.plataforma || "—"],
      ["Formato", d.formato || "—"],
      ["Inscritos", Number(d.inscritos || 0).toLocaleString("pt-BR")],
      ["RPM", Number(d.rpm) > 0 ? fmtMoeda.format(d.rpm) : "—"],
      ["Receita mensal", Number(d.receita_mensal) > 0 ? fmtMoeda.format(d.receita_mensal) : "—"],
    ];
    extra = d.link ? `<div class="detalhe-descricao"><strong>Link:</strong> ${escapeHtml(d.link)}</div>` : "";
  }

  const cor = CORES_MAPA[no.tipo] || "#94a3b8";
  const painel = document.getElementById("mapa-info");
  painel.innerHTML = `
    <button class="mapa-info-fechar" title="Fechar">&times;</button>
    <div class="mapa-info-cabecalho">
      <span class="cor-dot" style="background:${cor}"></span>
      <h4>${escapeHtml(truncar(titulo, 30))}</h4>
    </div>
    ${infos.map(([r, v]) => linhaInfo(r, v)).join("")}
    ${extra}
    ${listaVinculosHtml(no)}
  `;
  painel.querySelector(".mapa-info-fechar").addEventListener("click", () => {
    painel.classList.add("oculto");
    mapa.selecionado = null;
  });
  painel.querySelectorAll(".vin-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirVinculo(parseInt(btn.dataset.vin, 10), no));
  });
}

const PREFIXO_TIPO = { neg: "negocio", con: "contato", inv: "investimento", fun: "funcionario", vei: "veiculo" };
const TIPO_PREFIXO = Object.fromEntries(Object.entries(PREFIXO_TIPO).map(([p, t]) => [t, p]));

function nomeEntidade(prefixo, id) {
  const listas = {
    neg: estado.negocios,
    con: estado.contatos,
    inv: estado.investimentos,
    fun: estado.funcionarios,
    vei: estado.veiculos,
  };
  const campoModelo = prefixo === "vei" ? "modelo" : "nome";
  const achou = (listas[prefixo] || []).find((x) => x.id === id);
  return achou ? achou[campoModelo] : "?";
}

function listaVinculosHtml(no) {
  if (!estado.vinculos.length) return "";
  const linhas = estado.vinculos
    .filter((v) => {
      const aId = TIPO_PREFIXO[v.entidade_a_tipo] + v.entidade_a_id;
      const bId = TIPO_PREFIXO[v.entidade_b_tipo] + v.entidade_b_id;
      return aId === no.id || bId === no.id;
    })
    .map((v) => {
      const aId = TIPO_PREFIXO[v.entidade_a_tipo] + v.entidade_a_id;
      const outroPrefixo = aId === no.id ? v.entidade_b_tipo : v.entidade_a_tipo;
      const outroId = aId === no.id ? v.entidade_b_id : v.entidade_a_id;
      const nomeOutro = nomeEntidade(TIPO_PREFIXO[outroPrefixo], outroId);
      const valorTxt = Number(v.valor) > 0 ? " · " + fmtMoeda.format(v.valor) : "";
      const cor = CORES_RELACAO_MAPA[v.relacao] || "#94a3b8";
      return `
        <div class="vin-linha">
          <span class="cor-dot" style="background:${cor}"></span>
          <div class="vin-texto">
            <strong>${escapeHtml(v.relacao || "vínculo")}</strong>${valorTxt}
            <div class="vin-outro">${escapeHtml(truncar(nomeOutro, 26))}</div>
          </div>
          <button class="btn-icon vin-excluir" data-vin="${v.id}" title="Remover vínculo">&times;</button>
        </div>`;
    })
    .join("");

  if (!linhas) return "";
  return `<div class="vin-bloco"><div class="rotulo">Conexões na rede</div>${linhas}</div>`;
}

document.querySelectorAll('[id^="chk-map-"]').forEach((c) => {
  c.addEventListener("change", construirMapa);
});

document.getElementById("btn-mapa-reorganizar").addEventListener("click", () => {
  mapa.nos.forEach((n, idx) => {
    if (n.tipo === "eu") {
      n.x = 0;
      n.y = 0;
      return;
    }
    const ang = Math.random() * Math.PI * 2;
    const raio = 160 + Math.random() * 160;
    n.x = Math.cos(ang) * raio;
    n.y = Math.sin(ang) * raio;
    n.vx = 0;
    n.vy = 0;
  });
  mapa.tx = canvasMapa.clientWidth / 2;
  mapa.ty = canvasMapa.clientHeight / 2;
  mapa.zoom = 1;
});

function centralizarEm(no) {
  mapa.tx = canvasMapa.clientWidth / 2 - no.x * mapa.zoom;
  mapa.ty = canvasMapa.clientHeight / 2 - no.y * mapa.zoom;
}

function aplicarBuscaMapa() {
  const campo = document.getElementById("busca-mapa");
  const info = document.getElementById("mapa-busca-info");
  const termo = campo.value.trim().toLowerCase();

  if (!termo) {
    mapa.matches = [];
    mapa.matchIdx = 0;
    mapa.focoId = null;
    info.classList.add("oculto");
    return;
  }

  mapa.matches = mapa.nos.filter((n) =>
    (n.rotulo || "").toLowerCase().includes(termo)
  );
  if (mapa.matchIdx >= mapa.matches.length) mapa.matchIdx = 0;
  const alvo = mapa.matches[mapa.matchIdx];
  mapa.focoId = alvo ? alvo.id : null;

  info.classList.remove("oculto");
  info.textContent = mapa.matches.length
    ? `${mapa.matchIdx + 1}/${mapa.matches.length}`
    : "nenhum resultado";

  if (alvo) centralizarEm(alvo);
}

document.getElementById("busca-mapa").addEventListener("input", () => {
  mapa.matchIdx = 0;
  aplicarBuscaMapa();
});

document.getElementById("busca-mapa").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (mapa.matches.length > 1) {
      mapa.matchIdx = (mapa.matchIdx + 1) % mapa.matches.length;
      aplicarBuscaMapa();
    }
  } else if (e.key === "Escape") {
    e.target.value = "";
    mapa.matchIdx = 0;
    aplicarBuscaMapa();
  }
});

document.getElementById("btn-mapa-exportar").addEventListener("click", () => {
  if (!canvasMapa.width) return;
  const dpr = window.devicePixelRatio || 1;
  const saida = document.createElement("canvas");
  saida.width = canvasMapa.width;
  saida.height = canvasMapa.height + Math.round(34 * dpr);
  const ctx = saida.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, saida.width, saida.height);
  ctx.drawImage(canvasMapa, 0, 0);

  ctx.fillStyle = "#6366f1";
  ctx.font = `700 ${14 * dpr}px Inter, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    "Gestão Orus · Mapa da Rede",
    Math.round(16 * dpr),
    canvasMapa.height + Math.round(17 * dpr)
  );
  ctx.fillStyle = "#94a3b8";
  ctx.font = `${12 * dpr}px Inter, sans-serif`;
  ctx.textAlign = "right";
  ctx.fillText(
    new Date().toLocaleDateString("pt-BR") +
      " · " + estado.negocios.length + " negócios · " +
      estado.contatos.length + " contatos",
    saida.width - Math.round(16 * dpr),
    canvasMapa.height + Math.round(17 * dpr)
  );

  const link = document.createElement("a");
  link.download = "mapa-orus-" + hoje() + ".png";
  link.href = saida.toDataURL("image/png");
  link.click();
  mostrarToast("Mapa exportado como PNG!");
});

const btnNavMapa = document.querySelector('.nav-item[data-aba="mapa"]');
if (btnNavMapa) {
  btnNavMapa.addEventListener("click", () => {
    construirMapa();
    mapa.tx = canvasMapa.clientWidth / 2;
    mapa.ty = canvasMapa.clientHeight / 2;
    if (!mapa.rodando) lacoMapa();
  });
}

const CORES_RELACAO_MAPA = {
  "Presta serviço para": "#06b6d4",
  "É cliente de": "#10b981",
  "É fornecedor de": "#ef4444",
  "É parceiro de": "#8b5cf6",
  "Investe em": "#f59e0b",
  "É sócio de": "#6366f1",
  "Recebe dinheiro de": "#10b981",
};

async function carregarVinculos() {
  const { json } = await api("/api/vinculos");
  estado.vinculos = json;
  renderizarTabelaVinculos();
  renderizarEstatisticasRede();
}

function statusContrato(v) {
  const valor = Number(v.valor || 0);
  const monetaria = ["Presta serviço para", "É cliente de", "Recebe dinheiro de"].includes(v.relacao);
  if (!valor || !monetaria) return null;
  const realizado = Number(v.realizado_mes || 0);
  if (realizado <= 0) {
    return { pct: 0, classe: "#ef4444", rotulo: "Não entrou" };
  }
  const pct = realizado / valor;
  if (pct >= 0.999) return { pct, classe: "#10b981", rotulo: "Em dia" };
  if (pct >= 0.5) return { pct, classe: "#f59e0b", rotulo: `Parcial (${fmtPct.format(pct * 100)}%)` };
  return { pct, classe: "#ef4444", rotulo: `Atrasado (${fmtPct.format(pct * 100)}%)` };
}

function renderizarTabelaVinculos() {
  const tbody = document.getElementById("tabela-vinculos");
  const vazio = document.getElementById("vazio-vinculos");
  const totalEl = document.getElementById("vinculos-total");
  if (!tbody) return;

  tbody.innerHTML = "";
  vazio.classList.toggle("oculto", estado.vinculos.length > 0);

  let totalEsperado = 0;
  let totalEntrou = 0;
  estado.vinculos.forEach((v) => {
    totalEsperado += Number(v.valor || 0);
    totalEntrou += Number(v.realizado_mes || 0);
    const nomeA = nomeEntidade(TIPO_PREFIXO[v.entidade_a_tipo], v.entidade_a_id);
    const nomeB = nomeEntidade(TIPO_PREFIXO[v.entidade_b_tipo], v.entidade_b_id);
    const cor = CORES_RELACAO_MAPA[v.relacao] || "#94a3b8";
    const st = statusContrato(v);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${escapeHtml(nomeA)}</strong></td>
      <td><span class="tag" style="background:${cor}1a;color:${cor};border:1px solid ${cor}55">${escapeHtml(v.relacao || "vínculo")}</span></td>
      <td><strong>${escapeHtml(nomeB)}</strong></td>
      <td class="alinhar-direita">${Number(v.valor) > 0 ? fmtMoeda.format(v.valor) : '<span class="texto-mutado">—</span>'}</td>
      <td class="alinhar-direita ${Number(v.realizado_mes) > 0 ? "valor-positivo" : "texto-mutado"}">
        ${Number(v.realizado_mes) > 0 ? fmtMoeda.format(v.realizado_mes) : "—"}
      </td>
      <td>${st
        ? `<span class="tag" style="background:${st.classe}1a;color:${st.classe};border:1px solid ${st.classe}55"><strong>${st.rotulo}</strong></span>`
        : '<span class="texto-mutado">—</span>'}</td>
      <td>${escapeHtml(truncar(v.observacoes, 30)) || "&mdash;"}</td>
      <td class="alinhar-direita"><button class="btn-icon vin-tabela-excluir" data-id="${v.id}" title="Remover vínculo">&times;</button></td>
    `;
    tr.querySelector(".vin-tabela-excluir").addEventListener("click", async () => {
      if (!(await confirmar(`Remover o vínculo "${nomeA} → ${nomeB}"?`))) return;
      try {
        await api("/api/vinculos/" + v.id, { method: "DELETE" });
        mostrarToast("Vínculo removido.");
        await carregarVinculos();
        construirMapa();
      } catch (e) {
        mostrarToast(e.message, true);
      }
    });
    tbody.appendChild(tr);
  });

  totalEl.textContent =
    fmtMoeda.format(totalEsperado) +
    (totalEntrou > 0
      ? ` · entrou ${fmtMoeda.format(totalEntrou)}`
      : "");
}

function renderizarEstatisticasRede() {
  const vinculos = estado.vinculos;

  let totalContratos = 0;
  const conexoesPorEntidade = {};

  const chaveEntidade = (v, lado) =>
    TIPO_PREFIXO[v["entidade_" + lado + "_tipo"]] + v["entidade_" + lado + "_id"];

  vinculos.forEach((v) => {
    totalContratos += Number(v.valor || 0);
    ["a", "b"].forEach((lado) => {
      const k = chaveEntidade(v, lado);
      if (!conexoesPorEntidade[k]) conexoesPorEntidade[k] = { qtd: 0, valor: 0 };
      conexoesPorEntidade[k].qtd += 1;
      conexoesPorEntidade[k].valor += Number(v.valor || 0);
    });
  });

  document.getElementById("rede-qtd-vinculos").textContent = vinculos.length;
  document.getElementById("rede-total-contratos").textContent =
    fmtMoeda.format(totalContratos);

  const entidades = [];
  estado.negocios.forEach((n) => entidades.push({ id: "neg" + n.id, nome: n.nome, rotuloTipo: "Negócio" }));
  estado.contatos.forEach((c) => entidades.push({ id: "con" + c.id, nome: c.nome, rotuloTipo: "Contato" }));
  estado.investimentos.forEach((i) => entidades.push({ id: "inv" + i.id, nome: i.nome, rotuloTipo: "Investimento" }));
  estado.funcionarios.forEach((f) => entidades.push({ id: "fun" + f.id, nome: f.nome, rotuloTipo: "Funcionário" }));
  estado.veiculos.forEach((v) => entidades.push({ id: "vei" + v.id, nome: v.modelo, rotuloTipo: "Veículo" }));

  const topContato = entidades
    .filter((e) => e.id.startsWith("con") && conexoesPorEntidade[e.id])
    .sort((x, y) => conexoesPorEntidade[y.id].valor - conexoesPorEntidade[x.id].valor)[0];

  document.getElementById("rede-top-contato").textContent =
    topContato ? truncar(topContato.nome, 22) : "—";
  document.getElementById("rede-top-contato-valor").textContent = topContato
    ? fmtMoeda.format(conexoesPorEntidade[topContato.id].valor) + " em contratos"
    : "";

  const maisConectada = entidades
    .filter((e) => conexoesPorEntidade[e.id])
    .sort((x, y) => conexoesPorEntidade[y.id].qtd - conexoesPorEntidade[x.id].qtd)[0];

  document.getElementById("rede-top-conectado").textContent = maisConectada
    ? `${truncar(maisConectada.nome, 20)} (${maisConectada.rotuloTipo.charAt(0)})`
    : "—";
  document.getElementById("rede-top-conectado-qtd").textContent = maisConectada
    ? conexoesPorEntidade[maisConectada.id].qtd + " conexão(ões)"
    : "";

  const orfaos = entidades.filter(
    (e) => !conexoesPorEntidade[e.id] && e.rotuloTipo !== "Funcionário" && e.rotuloTipo !== "Veículo"
  );
  const bloco = document.getElementById("bloco-orfaos");
  const lista = document.getElementById("lista-orfaos");
  bloco.classList.toggle("oculto", orfaos.length === 0);
  lista.innerHTML = orfaos
    .map(
      (o) =>
        `<span class="rede-orfao-chip"><span class="cor-dot" style="background:${CORES_MAPA[o.id.slice(0, 3)] || "#94a3b8"}"></span>${escapeHtml(truncar(o.nome, 24))}</span>`
    )
    .join("");
}

function popularEntidades() {
  ["vin-entidade-a", "vin-entidade-b"].forEach((idSel) => {
    const sel = document.getElementById(idSel);
    const atual = sel.value;
    sel.innerHTML = "";
    const grupos = [
      ["Negócios", "neg", estado.negocios, "nome"],
      ["Contatos", "con", estado.contatos, "nome"],
      ["Investimentos", "inv", estado.investimentos, "nome"],
      ["Funcionários", "fun", estado.funcionarios, "nome"],
      ["Veículos", "vei", estado.veiculos, "modelo"],
    ];
    grupos.forEach(([rotulo, pref, arr, campo]) => {
      if (!arr.length) return;
      const og = document.createElement("optgroup");
      og.label = rotulo;
      arr.forEach((e) => {
        const o = document.createElement("option");
        o.value = pref + e.id;
        o.textContent = e[campo];
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    if (atual) sel.value = atual;
  });
}

const formVinculo = document.getElementById("form-vinculo");

document.getElementById("btn-novo-vinculo").addEventListener("click", abrirModalVinculo);

document.getElementById("btn-novo-vinculo-tabela").addEventListener("click", abrirModalVinculo);

function abrirModalVinculo() {
  if (!estado.negocios.length && !estado.contatos.length && !estado.investimentos.length &&
      !estado.funcionarios.length && !estado.veiculos.length) {
    mostrarToast("Cadastre negócios, contatos ou investimentos primeiro.", true);
    return;
  }
  formVinculo.reset();
  popularEntidades();
  document.getElementById("modal-vinculo").classList.remove("oculto");
}

formVinculo.addEventListener("submit", async (e) => {
  e.preventDefault();

  const parseEntidade = (valorSel) => {
    const m = valorSel.match(/^([a-z]+)(\d+)$/);
    if (!m) return null;
    const tipo = PREFIXO_TIPO[m[1]];
    return tipo ? { tipo, id: parseInt(m[2], 10) } : null;
  };

  const a = parseEntidade(document.getElementById("vin-entidade-a").value);
  const b = parseEntidade(document.getElementById("vin-entidade-b").value);
  const relacao = document.getElementById("vin-relacao").value;

  if (!a || !b || !relacao) {
    mostrarToast("Preencha as entidades e a relação.", true);
    return;
  }

  const dados = {
    entidade_a_tipo: a.tipo,
    entidade_a_id: a.id,
    entidade_b_tipo: b.tipo,
    entidade_b_id: b.id,
    relacao,
    valor: document.getElementById("vin-valor").value,
    observacoes: document.getElementById("vin-observacoes").value.trim(),
  };

  try {
    await api("/api/vinculos", { method: "POST", corpo: JSON.stringify(dados) });
    mostrarToast("Vínculo criado!");
    document.getElementById("modal-vinculo").classList.add("oculto");
    await carregarVinculos();
    construirMapa();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

async function excluirVinculo(id, noSelecionado) {
  if (!(await confirmar("Remover este vínculo da rede?"))) return;
  try {
    await api("/api/vinculos/" + id, { method: "DELETE" });
    mostrarToast("Vínculo removido.");
    await carregarVinculos();
    construirMapa();
    if (noSelecionado && mapa.selecionado === noSelecionado) selecionarNo(noSelecionado);
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

const CORES_LOG = {
  "sessão": "#64748b",
  "conta": "#6366f1",
  "negócio": "#3b82f6",
  "transação": "#10b981",
  "funcionário": "#06b6d4",
  "ponto": "#0891b2",
  "veículo": "#94a3b8",
  "reunião": "#f59e0b",
  "investimento": "#d97706",
  "contato": "#8b5cf6",
  "vínculo": "#7c3aed",
};

function formatarDataHora(criadoEm) {
  if (!criadoEm) return "—";
  const [data, hora] = criadoEm.split(" ");
  return formatarDataPt(data) + " · " + (hora || "").slice(0, 5);
}

async function carregarLogs() {
  try {
    const entidade = document.getElementById("filtro-log-entidade").value;
    const busca = document.getElementById("busca-logs").value.trim();
    const params = new URLSearchParams();
    if (entidade) params.set("entidade", entidade);
    if (busca) params.set("busca", busca);
    const { json } = await api("/api/logs?" + params.toString());

    document.getElementById("log-total").textContent = json.total;
    document.getElementById("log-exibidos").textContent = json.registros.length;

    const tbody = document.getElementById("tabela-logs");
    tbody.innerHTML = "";
    document.getElementById("vazio-logs").classList.toggle("oculto", json.registros.length > 0);

    json.registros.forEach((log) => {
      const cor = CORES_LOG[log.entidade] || "#64748b";
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="texto-mutado">${formatarDataHora(log.criado_em)}</td>
        <td><span class="tag" style="background:${cor}1a;color:${cor};border:1px solid ${cor}55"><strong>${escapeHtml(log.acao)}</strong></span></td>
        <td>${escapeHtml(log.entidade || "—")}</td>
        <td><strong>${escapeHtml(log.nome || "—")}</strong></td>
        <td class="texto-mutado">${escapeHtml(log.detalhes) || "&mdash;"}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

document.querySelector('.nav-item[data-aba="historico"]').addEventListener("click", () => {
  carregarLogs();
});

document.getElementById("btn-atualizar-logs").addEventListener("click", carregarLogs);

document.getElementById("filtro-log-entidade").addEventListener("change", carregarLogs);

let timerBuscaLogs = null;
document.getElementById("busca-logs").addEventListener("input", () => {
  clearTimeout(timerBuscaLogs);
  timerBuscaLogs = setTimeout(carregarLogs, 300);
});

document.getElementById("form-senha").addEventListener("submit", async (e) => {
  e.preventDefault();
  const atual = document.getElementById("sen-atual").value;
  const nova = document.getElementById("sen-nova").value;
  const confirmar = document.getElementById("sen-confirmar").value;

  if (nova !== confirmar) {
    mostrarToast("As novas senhas não coincidem.", true);
    return;
  }

  try {
    const { json } = await api("/api/alterar-senha", {
      method: "POST",
      corpo: JSON.stringify({ senha_atual: atual, nova_senha: nova }),
    });
    mostrarToast(json.mensagem || "Senha alterada com sucesso!");
    document.getElementById("form-senha").reset();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

document.getElementById("btn-backup-json").addEventListener("click", () => {
  window.location.href = "/api/backup";
  mostrarToast("Backup sendo gerado...");
});

document.getElementById("btn-export-csv").addEventListener("click", () => {
  window.location.href = "/api/exportar/transacoes";
  mostrarToast("Planilha CSV sendo gerada...");
});

const inputRestaurar = document.getElementById("input-restaurar");

document.getElementById("btn-restaurar-backup").addEventListener("click", () => {
  inputRestaurar.click();
});

inputRestaurar.addEventListener("change", async () => {
  const arquivo = inputRestaurar.files[0];
  if (!arquivo) return;
  inputRestaurar.value = "";

  const ok = await confirmar(
    `Isso vai APAGAR todos os seus dados atuais e substituir pelo conteúdo de "${arquivo.name}".\n\nTem certeza absoluta? Esta ação não pode ser desfeita.`,
    "Restaurar backup"
  );
  if (!ok) return;

  try {
    const fd = new FormData();
    fd.append("arquivo", arquivo);
    const resp = await fetch("/api/restaurar", { method: "POST", body: fd });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.erro || "Erro ao restaurar backup.");
    mostrarToast(json.mensagem || "Backup restaurado!");
    await carregarTudo();
    await carregarTransacoes();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

function verificarLembretes() {
  const banner = document.getElementById("lembretes-flutuante");
  const hojeStr = hoje();
  const janelas = { no_dia: 0, "1_dia": 1, "2_dias": 2, "1_semana": 7 };

  const avisos = [];
  estado.reunioes.forEach((r) => {
    if (!r.lembrete || !janelas.hasOwnProperty(r.lembrete)) return;
    const dias = Math.round((new Date(r.data + "T00:00:00") - new Date(hojeStr + "T00:00:00")) / 86400000);
    if (dias < 0 || dias > janelas[r.lembrete]) return;
    avisos.push({ titulo: r.titulo, data: r.data, hora: r.hora, local: r.local, dias });
  });

  const chave = "lembretes_vistos_" + hojeStr;
  const vistos = JSON.parse(sessionStorage.getItem(chave) || "[]");

  if (!avisos.length) {
    banner.classList.add("oculto");
    return;
  }

  banner.innerHTML = `
    <div class="lembretes-topo">
      <strong>&#128276; Lembretes</strong>
      <button id="btn-fechar-lembretes" title="Fechar">&times;</button>
    </div>
    ${avisos
      .map(
        (a) => `
        <div class="lembrete-item">
          <div class="lembrete-titulo">${escapeHtml(a.titulo)}</div>
          <div class="lembrete-sub">
            ${a.dias === 0 ? "&#128292; Hoje" : a.dias === 1 ? "Amanhã" : "Em " + a.dias + " dias"}
            ${a.hora ? " · " + escapeHtml(a.hora) : ""}${a.local ? " · " + escapeHtml(a.local) : ""}
          </div>
        </div>`
      )
      .join("")}
    <button class="btn btn-secundario btn-full" id="btn-ok-lembretes">Entendi</button>
  `;
  banner.classList.remove("oculto");

  document.getElementById("btn-fechar-lembretes").addEventListener("click", () => {
    sessionStorage.setItem(chave, JSON.stringify(avisos.map((a) => a.titulo)));
    banner.classList.add("oculto");
  });
  document.getElementById("btn-ok-lembretes").addEventListener("click", () => {
    sessionStorage.setItem(chave, JSON.stringify(avisos.map((a) => a.titulo)));
    banner.classList.add("oculto");
  });

  if (vistos.length && vistos.length >= avisos.length) {
    banner.classList.add("oculto");
  }
}

async function abrirDossieContato(id) {
  const c = estado.contatos.find((x) => x.id === id);
  if (!c) return;
  try {
    await carregarVinculos();
    const meusVinculos = estado.vinculos.filter(
      (v) =>
        (v.entidade_a_tipo === "contato" && v.entidade_a_id === id) ||
        (v.entidade_b_tipo === "contato" && v.entidade_b_id === id)
    );
    const transacoesContato = estado.transacoes.filter((t) => t.contato_id === id);
    const reunioes = estado.reunioes.filter((r) =>
      (r.com_quem || "").toLowerCase().includes(c.nome.toLowerCase().split(" ")[0])
    );

    const totalContratos = meusVinculos.reduce((s, v) => s + Number(v.valor || 0), 0);
    const receitas = transacoesContato.filter((t) => t.tipo === "receita").reduce((s, t) => s + Number(t.valor), 0);
    const despesas = transacoesContato.filter((t) => t.tipo === "despesa").reduce((s, t) => s + Number(t.valor), 0);

    const porMes = {};
    transacoesContato.forEach((t) => {
      const mes = (t.data || "").slice(0, 7);
      if (!mes) return;
      porMes[mes] = porMes[mes] || { rec: 0, desp: 0 };
      if (t.tipo === "receita") porMes[mes].rec += Number(t.valor);
      else porMes[mes].desp += Number(t.valor);
    });
    const meses = Object.keys(porMes).sort().slice(-12);
    const maxMes = Math.max(...meses.map((m) => Math.max(porMes[m].rec, porMes[m].disp || porMes[m].desp)), 1);

    document.getElementById("detalhe-titulo").textContent = "Dossiê — " + c.nome;

    document.getElementById("detalhe-corpo").innerHTML = `
      <div class="detalhe-infos">
        ${linhaInfo("Relação", c.relacao || "—")}
        ${linhaInfo("Empresa", c.empresa || "—")}
        ${linhaInfo("Telefone", c.telefone || "—")}
        ${linhaInfo("E-mail", c.email || "—")}
        ${linhaInfo("Rede social", c.rede_social || "—")}
        ${linhaInfo("Cidade", c.cidade || "—")}
      </div>

      <div class="dossie-bloco">
        <h4>Resumo financeiro</h4>
        <div class="cartoes-resumo">
          <div class="cartao invest-total"><div class="cartao-rotulo">Contratos</div><div class="cartao-valor">${fmtMoeda.format(totalContratos)}</div></div>
          <div class="cartao receitas"><div class="cartao-rotulo">Receitas registradas</div><div class="cartao-valor">${fmtMoeda.format(receitas)}</div></div>
          <div class="cartao despesas"><div class="cartao-rotulo">Despesas registradas</div><div class="cartao-valor">${fmtMoeda.format(despesas)}</div></div>
        </div>
      </div>

      ${meusVinculos.length ? `
      <div class="dossie-bloco">
        <h4>Contratos e vínculos (${meusVinculos.length})</h4>
        <div class="tabela-wrapper">
          <table class="tabela">
            <thead><tr><th>Com</th><th>Relação</th><th class="alinhar-direita">Valor/mês</th></tr></thead>
            <tbody>
              ${meusVinculos
                .map((v) => {
                  const ehA = v.entidade_a_tipo === "contato" && v.entidade_a_id === id;
                  const outro = ehA
                    ? nomeEntidade(TIPO_PREFIXO[v.entidade_b_tipo], v.entidade_b_id)
                    : nomeEntidade(TIPO_PREFIXO[v.entidade_a_tipo], v.entidade_a_id);
                  return `<tr><td>${escapeHtml(truncar(outro, 26))}</td><td>${escapeHtml(v.relacao || "vínculo")}</td><td class="alinhar-direita">${Number(v.valor) > 0 ? fmtMoeda.format(v.valor) : "—"}</td></tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>` : ""}

      <div class="dossie-bloco">
        <h4>Histórico mensal com este contato</h4>
        ${!meses.length
          ? '<div class="grafico-vazio">Nenhuma transação marcada com este contato.</div>'
          : `<div class="grafico-barras" style="height:120px">
              ${meses
                .map((m) => `
                  <div class="grafico-coluna">
                    <div class="valores"><span>${fmtMoeda.format(porMes[m].rec)}</span></div>
                    <div class="grafico-barras-linhas">
                      <div class="grafico-barra receita" style="height:${Math.max((porMes[m].rec / maxMes) * 100, 2)}%"></div>
                      <div class="grafico-barra despesa" style="height:${Math.max((porMes[m].desp / maxMes) * 100, 2)}%"></div>
                    </div>
                    <div class="rotulo">${m.slice(5)}/${m.slice(2, 4)}</div>
                  </div>`)
                .join("")}
             </div>`}
      </div>

      ${reunioes.length ? `
      <div class="dossie-bloco">
        <h4>Reuniões relacionadas (${reunioes.length})</h4>
        <ul class="dossie-lista">
          ${reunioes.map((r) => `<li>&#128197; ${formatarDataPt(r.data)} — ${escapeHtml(r.titulo)}</li>`).join("")}
        </ul>
      </div>` : ""}
    `;

    document.getElementById("modal-negocio-detalhe").classList.remove("oculto");
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

const modalBuscaGlobal = document.getElementById("modal-busca-global");
const inputBuscaGlobal = document.getElementById("busca-global-input");
const resultadosBuscaGlobal = document.getElementById("busca-global-resultados");

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    modalBuscaGlobal.classList.remove("oculto");
    inputBuscaGlobal.value = "";
    inputBuscaGlobal.focus();
    resultadosBuscaGlobal.innerHTML = '<div class="texto-mutado busca-dica">Digite para buscar em tudo...</div>';
  }
});

function irParaAba(aba) {
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("ativa"));
  document.querySelectorAll(".aba").forEach((a) => a.classList.remove("ativa"));
  const btn = document.querySelector(`.nav-item[data-aba="${aba}"]`);
  const sec = document.getElementById("aba-" + aba);
  if (btn) btn.classList.add("ativa");
  if (sec) sec.classList.add("ativa");
}

function buscarGlobal() {
  const termo = inputBuscaGlobal.value.trim().toLowerCase();
  if (termo.length < 2) {
    resultadosBuscaGlobal.innerHTML = '<div class="texto-mutado busca-dica">Digite pelo menos 2 letras...</div>';
    return;
  }

  const achados = [];
  estado.negocios.forEach((n) => {
    if ((n.nome + " " + (n.segmento || "")).toLowerCase().includes(termo))
      achados.push({ aba: "negocios", icone: "&#127970;", rotulo: n.nome, sub: "Negócio · " + (n.segmento || TIPOS_LABEL[n.tipo]) });
  });
  estado.contatos.forEach((c) => {
    if ((c.nome + " " + (c.empresa || "")).toLowerCase().includes(termo))
      achados.push({ aba: "contatos", icone: "&#128100;", rotulo: c.nome, sub: "Contato · " + (c.empresa || c.relacao || ""), contatoId: c.id });
  });
  estado.investimentos.forEach((i) => {
    if ((i.nome + " " + (i.tipo || "")).toLowerCase().includes(termo))
      achados.push({ aba: "investimentos", icone: "&#128200;", rotulo: i.nome, sub: "Investimento · " + (i.tipo || "") });
  });
  estado.reunioes.forEach((r) => {
    if ((r.titulo + " " + (r.com_quem || "")).toLowerCase().includes(termo))
      achados.push({ aba: "reunioes", icone: "&#128197;", rotulo: r.titulo, sub: "Reunião · " + formatarDataPt(r.data) });
  });
  estado.funcionarios.forEach((f) => {
    if ((f.nome + " " + (f.funcao || "")).toLowerCase().includes(termo))
      achados.push({ aba: "funcionarios", icone: "&#128188;", rotulo: f.nome, sub: "Funcionário · " + (f.funcao || "") });
  });
  estado.veiculos.forEach((v) => {
    if ((v.modelo + " " + (v.placa || "")).toLowerCase().includes(termo))
      achados.push({ aba: "veiculos", icone: "&#128663;", rotulo: v.modelo, sub: "Veículo · " + (v.placa || "") });
  });
  estado.transacoes.forEach((t) => {
    if ((t.descricao + " " + t.categoria).toLowerCase().includes(termo))
      achados.push({
        aba: "financeiro",
        icone: t.tipo === "receita" ? "&#8593;" : "&#8595;",
        rotulo: truncar(t.descricao || t.categoria, 34),
        sub: (t.tipo === "receita" ? "Receita" : "Despesa") + " · " + fmtMoeda.format(t.valor),
      });
  });

  if (!achados.length) {
    resultadosBuscaGlobal.innerHTML = '<div class="texto-mutado busca-dica">Nada encontrado.</div>';
    return;
  }

  resultadosBuscaGlobal.innerHTML = achados
    .slice(0, 20)
    .map(
      (a, i) => `
      <div class="busca-item" data-i="${i}">
        <span class="busca-icone">${a.icone}</span>
        <div>
          <div class="busca-rotulo">${escapeHtml(truncar(a.rotulo, 40))}</div>
          <div class="texto-mutado busca-sub">${a.sub}</div>
        </div>
      </div>`
    )
    .join("");

  resultadosBuscaGlobal.querySelectorAll(".busca-item").forEach((el) => {
    el.addEventListener("click", () => {
      const item = achados[parseInt(el.dataset.i, 10)];
      irParaAba(item.aba);
      modalBuscaGlobal.classList.add("oculto");
      if (item.aba === "contatos" && item.contatoId) abrirDossieContato(item.contatoId);
    });
  });
}

inputBuscaGlobal.addEventListener("input", buscarGlobal);

const NIVEIS_INSIGHT = {
  ok: { cor: "#10b981", rotulo: "OK" },
  atencao: { cor: "#f59e0b", rotulo: "Atenção" },
  critico: { cor: "#ef4444", rotulo: "Crítico" },
};

async function carregarInsights() {
  const container = document.getElementById("lista-insights");
  try {
    const { json } = await api("/api/ia/insights");
    container.innerHTML = json
      .map(
        (i) => `
        <div class="insight-card" style="border-left-color:${NIVEIS_INSIGHT[i.nivel].cor}">
          <span class="insight-icone">${i.icone}</span>
          <div class="insight-corpo">
            <div class="insight-titulo">
              ${escapeHtml(i.titulo)}
              <span class="tag" style="background:${NIVEIS_INSIGHT[i.nivel].cor}1a;color:${NIVEIS_INSIGHT[i.nivel].cor};border:1px solid ${NIVEIS_INSIGHT[i.nivel].cor}55">${NIVEIS_INSIGHT[i.nivel].rotulo}</span>
            </div>
            <div class="insight-texto">${escapeHtml(i.texto)}</div>
          </div>
        </div>`
      )
      .join("");
  } catch (e) {
    container.innerHTML = '<div class="texto-mutado">Não consegui analisar agora.</div>';
  }
}

function adicionarMensagem(texto, souEu) {
  const area = document.getElementById("chat-mensagens");
  const div = document.createElement("div");
  div.className = "chat-msg " + (souEu ? "eu" : "ia");
  div.innerHTML = texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

async function enviarPergunta(pergunta) {
  if (!pergunta.trim()) return;
  adicionarMensagem(escapeHtml(pergunta), true);
  const input = document.getElementById("chat-input");
  input.value = "";
  try {
    const { json } = await api("/api/ia/perguntar", {
      method: "POST",
      corpo: JSON.stringify({ pergunta }),
    });
    setTimeout(() => adicionarMensagem(json.resposta, false), 350);
  } catch (e) {
    adicionarMensagem("Ops, tive um problema pra responder. Tenta de novo!", false);
  }
}

document.getElementById("form-chat").addEventListener("submit", (e) => {
  e.preventDefault();
  enviarPergunta(document.getElementById("chat-input").value);
});

document.querySelectorAll(".chat-sugestao").forEach((btn) => {
  btn.addEventListener("click", () => enviarPergunta(btn.textContent));
});

document.getElementById("btn-recarregar-insights").addEventListener("click", carregarInsights);

document.querySelector('.nav-item[data-aba="assistente"]').addEventListener("click", () => {
  carregarInsights();
  const chat = document.getElementById("chat-mensagens");
  if (!chat.dataset.iniciado) {
    chat.dataset.iniciado = "1";
    adicionarMensagem(
      "Olá! Sou o assistente da **Gestão Orus**. Pergunte o quiser sobre seus números — ou clique nas sugestões abaixo.",
      false
    );
  }
});

const ETAPAS_EST = {
  planejamento: "Planejamento",
  teste: "Em teste",
  validada: "Validada",
  escalando: "Escalando",
};
const ETAPAS_ORDEM = ["planejamento", "teste", "validada", "escalando"];

async function carregarNichos() {
  const { json } = await api("/api/nichos");
  estado.nichos = json;
  renderizarNichos();
}

async function carregarEstrategias() {
  const { json } = await api("/api/estrategias");
  estado.estrategias = json;
  renderizarEstrategias();
}

function corNicho(nicho) {
  if (nicho && nicho.cor) return nicho.cor;
  return "#6366f1";
}

function nichoDe(est) {
  return (estado.nichos || []).find((n) => n.id === est.nicho_id) || null;
}

function estrategiasFiltradas() {
  const termo = (estado.buscaEstrategias || "").toLowerCase();
  const nichoFiltro = estado.filtroEstNicho;
  return (estado.estrategias || []).filter((e) => {
    if (nichoFiltro) {
      if (String(nichoFiltro) === "sem" && e.nicho_id) return false;
      if (String(nichoFiltro) !== "sem" && String(e.nicho_id) !== String(nichoFiltro)) return false;
    }
    if (termo && !(e.titulo + " " + (e.tipo || "") + " " + (e.conteudo || "")).toLowerCase().includes(termo)) return false;
    return true;
  });
}

function renderizarNichos() {
  const lista = document.getElementById("lista-nichos");
  const vazio = document.getElementById("vazio-nichos");
  lista.innerHTML = "";
  vazio.classList.toggle("oculto", estado.nichos.length > 0);
  estado.nichos.forEach((n) => {
    const qtd = estado.estrategias.filter((e) => e.nicho_id === n.id).length;
    const chip = document.createElement("div");
    chip.className = "nicho-chip";
    chip.innerHTML = `
      <span class="cor-dot" style="background:${corNicho(n)}"></span>
      <span class="nicho-nome">${escapeHtml(n.nome)}</span>
      <span class="nicho-qtd">${qtd} estrat.</span>
      <button class="btn-icon nicho-excluir" data-id="${n.id}" title="Excluir nicho">&times;</button>
    `;
    lista.appendChild(chip);
  });
  lista.querySelectorAll(".nicho-excluir").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const n = estado.nichos.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (!n) return;
      if (!(await confirmar(`Excluir o nicho "${n.nome}"? As estratégias dele ficam sem nicho.`))) return;
      try {
        await api("/api/nichos/" + n.id, { method: "DELETE" });
        mostrarToast("Nicho excluído.");
        await carregarNichos();
        await carregarEstrategias();
      } catch (e) {
        mostrarToast(e.message, true);
      }
    });
  });

  const filtro = document.getElementById("filtro-est-nicho");
  const atual = filtro.value;
  filtro.innerHTML = '<option value="">Todos os nichos</option><option value="sem">Sem nicho</option>';
  estado.nichos.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = n.nome;
    filtro.appendChild(opt);
  });
  if (atual) filtro.value = atual;

  const sel = document.getElementById("est-nicho");
  const selAtual = sel.value;
  sel.innerHTML = '<option value="">Sem nicho</option>';
  estado.nichos.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = n.nome;
    sel.appendChild(opt);
  });
  if (selAtual) sel.value = selAtual;
}

function renderizarEstrategias() {
  renderizarNichos();
  renderizarKanban();
  construirMapaEstrategias();
}

function renderizarKanban() {
  const lista = estrategiasFiltradas();
  ETAPAS_ORDEM.forEach((etapa) => {
    const col = document.getElementById("kanban-" + etapa);
    const cont = document.getElementById("kanban-n-" + etapa);
    const itens = lista.filter((e) => (e.etapa || "planejamento") === etapa);
    cont.textContent = itens.length;
    col.innerHTML = "";
    itens.forEach((e) => {
      const nicho = nichoDe(e);
      const card = document.createElement("div");
      card.className = "kanban-card";
      card.draggable = true;
      card.dataset.id = e.id;
      card.innerHTML = `
        <div class="kanban-card-topo">
          ${nicho ? `<span class="kanban-nicho" style="background:${corNicho(nicho)}22;color:${corNicho(nicho)};border:1px solid ${corNicho(nicho)}55">${escapeHtml(nicho.nome)}</span>` : '<span class="kanban-nicho sem">Sem nicho</span>'}
          ${e.tipo ? `<span class="tag tag-segmento">${escapeHtml(e.tipo)}</span>` : ""}
        </div>
        <div class="kanban-card-titulo">${escapeHtml(e.titulo)}</div>
        ${e.conteudo ? `<div class="kanban-card-conteudo">${escapeHtml(e.conteudo.length > 120 ? e.conteudo.slice(0, 120) + "…" : e.conteudo)}</div>` : ""}
        <div class="kanban-card-acoes">
          <button class="card-editar est-editar" data-id="${e.id}">Editar</button>
          <button class="negocio-excluir est-excluir" data-id="${e.id}">Excluir</button>
        </div>
      `;
      col.appendChild(card);
    });
  });

  document.querySelectorAll(".kanban-card").forEach((card) => {
    card.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/plain", card.dataset.id);
      card.classList.add("arrastando");
    });
    card.addEventListener("dragend", () => card.classList.remove("arrastando"));
  });
  document.querySelectorAll(".kanban-lista").forEach((col) => {
    col.addEventListener("dragover", (e) => {
      e.preventDefault();
      col.classList.add("sobre");
    });
    col.addEventListener("dragleave", () => col.classList.remove("sobre"));
    col.addEventListener("drop", async (e) => {
      e.preventDefault();
      col.classList.remove("sobre");
      const id = parseInt(e.dataTransfer.getData("text/plain"), 10);
      const etapa = col.parentElement.dataset.etapa;
      const est = estado.estrategias.find((x) => x.id === id);
      if (!est || (est.etapa || "planejamento") === etapa) return;
      try {
        await api("/api/estrategias/" + id, { method: "PUT", corpo: JSON.stringify({ etapa }) });
        mostrarToast(`"${est.titulo}" movida para ${ETAPAS_EST[etapa]}.`);
        await carregarEstrategias();
      } catch (err) {
        mostrarToast(err.message, true);
      }
    });
  });

  document.querySelectorAll(".est-editar").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const est = estado.estrategias.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (est) abrirModalEstrategia(est);
    });
  });
  document.querySelectorAll(".est-excluir").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const est = estado.estrategias.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (!est) return;
      if (!(await confirmar(`Excluir a estratégia "${est.titulo}"?`))) return;
      try {
        await api("/api/estrategias/" + est.id, { method: "DELETE" });
        mostrarToast("Estratégia excluída.");
        await carregarEstrategias();
      } catch (err) {
        mostrarToast(err.message, true);
      }
    });
  });
}

const mapaEst = {
  nos: [],
  ligacoes: [],
  zoom: 1,
  tx: 0,
  ty: 0,
  arrastando: null,
  pan: null,
  selecionado: null,
  hover: null,
  rodando: false,
  moveu: false,
};

const canvasEst = document.getElementById("estrategias-canvas");
const ctxEst = canvasEst.getContext("2d");

function construirMapaEstrategias() {
  const antigos = {};
  mapaEst.nos.forEach((n) => (antigos[n.id] = n));
  const lista = estrategiasFiltradas();
  const nichosVisiveis = estado.nichos.filter((n) =>
    !estado.filtroEstNicho || String(estado.filtroEstNicho) === String(n.id)
  );

  const nos = [];
  const ligacoes = [];
  const hubSemNicho = { id: "__sem_nicho", tipo: "nicho", rotulo: "Sem nicho", cor: "#94a3b8", dados: null };

  const temSemNicho = lista.some((e) => !e.nicho_id);
  if (temSemNicho || !lista.length) {
    nos.push(hubSemNicho);
  }
  nichosVisiveis.forEach((n) => {
    if (!lista.some((e) => e.nicho_id === n.id) && estado.filtroEstNicho) {
      nos.push({ id: "nic" + n.id, tipo: "nicho", rotulo: n.nome, cor: corNicho(n), dados: n });
      return;
    }
    if (lista.some((e) => e.nicho_id === n.id) || !estado.filtroEstNicho) {
      nos.push({ id: "nic" + n.id, tipo: "nicho", rotulo: n.nome, cor: corNicho(n), dados: n });
    }
  });

  lista.forEach((e) => {
    const nid = "est" + e.id;
    nos.push({ id: nid, tipo: "estrategia", rotulo: e.titulo, etapa: e.etapa || "planejamento", dados: e });
    const hubId = e.nicho_id ? "nic" + e.nicho_id : "__sem_nicho";
    if (nos.find((n) => n.id === hubId)) ligacoes.push([hubId, nid]);
  });

  nos.forEach((n, idx) => {
    const velho = antigos[n.id];
    if (velho) {
      n.x = velho.x;
      n.y = velho.y;
      n.vx = 0;
      n.vy = 0;
    } else {
      const ang = (idx / Math.max(nos.length, 1)) * Math.PI * 2 + Math.random() * 0.5;
      const raio = n.tipo === "nicho" ? 60 + Math.random() * 60 : 200 + Math.random() * 140;
      n.x = Math.cos(ang) * raio;
      n.y = Math.sin(ang) * raio;
      n.vx = 0;
      n.vy = 0;
    }
    n.r = n.tipo === "nicho" ? 26 : 16;
  });

  mapaEst.nos = nos;
  mapaEst.ligacoes = ligacoes;

  document.getElementById("mapa-est-vazio").classList.toggle("oculto", nos.length > 0);

  const info = document.getElementById("mapa-est-info");
  if (mapaEst.selecionado && !nos.find((n) => n.id === mapaEst.selecionado.id)) {
    mapaEst.selecionado = null;
    info.classList.add("oculto");
  }

  const legenda = document.getElementById("mapa-est-legenda");
  legenda.innerHTML =
    nos
      .filter((n) => n.tipo === "nicho")
      .map((n) => `<span><i class="cor-dot" style="background:${n.cor}"></i> ${escapeHtml(n.rotulo)}</span>`)
      .join("") +
    `<span class="legenda-tamanho">&#9679; Tamanho = nicho (hub) / estratégia</span>`;

  if (!mapaEst.rodando && document.getElementById("aba-estrategias").classList.contains("ativa") && viewEstrategias() === "mapa") {
    lacoMapaEst();
  }
}

const CORES_ETAPA = {
  planejamento: "#94a3b8",
  teste: "#f59e0b",
  validada: "#10b981",
  escalando: "#6366f1",
};

function viewEstrategias() {
  const r = document.querySelector('input[name="est-view"]:checked');
  return r ? r.value : "mapa";
}

function lacoMapaEst() {
  if (mapaEst.rodando) return;
  mapaEst.rodando = true;
  passoMapaEst();
}

function fisicaMapaEst() {
  const nos = mapaEst.nos;
  for (let i = 0; i < nos.length; i++) {
    for (let j = i + 1; j < nos.length; j++) {
      const a = nos[i];
      const b = nos[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 100) d2 = 100;
      const d = Math.sqrt(d2);
      const f = 60000 / d2;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      a.vx -= fx;
      a.vy -= fy;
      b.vx += fx;
      b.vy += fy;
    }
  }
  mapaEst.ligacoes.forEach(([ida, idb]) => {
    const a = nos.find((n) => n.id === ida);
    const b = nos.find((n) => n.id === idb);
    if (!a || !b || a === mapaEst.arrastando || b === mapaEst.arrastando) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const f = (d - 190) * 0.015;
    const fx = (dx / d) * f;
    const fy = (dy / d) * f;
    a.vx += fx;
    a.vy += fy;
    b.vx -= fx;
    b.vy -= fy;
  });
  nos.forEach((n) => {
    if (n === mapaEst.arrastando) return;
    n.vx -= n.x * 0.004;
    n.vy -= n.y * 0.004;
    n.vx *= 0.85;
    n.vy *= 0.85;
    const v = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
    if (v > 14) {
      n.vx = (n.vx / v) * 14;
      n.vy = (n.vy / v) * 14;
    }
    n.x += n.vx;
    n.y += n.vy;
  });
}

function passoMapaEst() {
  if (!mapaEst.rodando) return;
  const abaAtiva = document.getElementById("aba-estrategias").classList.contains("ativa");
  const ehMapa = viewEstrategias() === "mapa";
  if (abaAtiva && ehMapa) {
    const pai = canvasEst.parentElement;
    const largura = pai.clientWidth;
    const altura = Math.max(pai.clientHeight, 480);
    const dpr = window.devicePixelRatio || 1;
    if (canvasEst.width !== largura * dpr || canvasEst.height !== altura * dpr) {
      canvasEst.width = largura * dpr;
      canvasEst.height = altura * dpr;
      canvasEst.style.width = largura + "px";
      canvasEst.style.height = altura + "px";
    }
    if (mapaEst.nos.length > 0) fisicaMapaEst();

    ctxEst.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctxEst.clearRect(0, 0, largura, altura);
    ctxEst.save();
    ctxEst.translate(mapaEst.tx, mapaEst.ty);
    ctxEst.scale(mapaEst.zoom, mapaEst.zoom);

    mapaEst.ligacoes.forEach(([ida, idb]) => {
      const a = mapaEst.nos.find((n) => n.id === ida);
      const b = mapaEst.nos.find((n) => n.id === idb);
      if (!a || !b) return;
      const dest = mapaEst.selecionado && (a === mapaEst.selecionado || b === mapaEst.selecionado);
      ctxEst.strokeStyle = dest ? (a.tipo === "nicho" ? a.cor : b.cor || "#6366f1") : "rgba(100,116,139,0.35)";
      ctxEst.globalAlpha = dest ? 1 : 0.8;
      ctxEst.lineWidth = dest ? 2.5 : 1.4;
      ctxEst.beginPath();
      ctxEst.moveTo(a.x, a.y);
      ctxEst.lineTo(b.x, b.y);
      ctxEst.stroke();
      ctxEst.globalAlpha = 1;
    });

    mapaEst.nos.forEach((n) => {
      const ehSel = n === mapaEst.selecionado;
      const ehHover = n === mapaEst.hover;
      if (ehSel || ehHover) {
        ctxEst.beginPath();
        ctxEst.arc(n.x, n.y, n.r + 5, 0, Math.PI * 2);
        ctxEst.fillStyle = "rgba(99,102,241,0.18)";
        ctxEst.fill();
      }
      ctxEst.beginPath();
      ctxEst.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      if (n.tipo === "nicho") {
        ctxEst.fillStyle = n.cor || "#6366f1";
      } else {
        ctxEst.fillStyle = "#ffffff";
      }
      ctxEst.fill();
      ctxEst.lineWidth = ehSel ? 3 : 2;
      ctxEst.strokeStyle = n.tipo === "nicho" ? "#ffffff" : CORES_ETAPA[n.etapa] || "#94a3b8";
      if (n.tipo === "nicho") {
        ctxEst.shadowColor = n.cor || "#6366f1";
        ctxEst.shadowBlur = 12;
      }
      ctxEst.stroke();
      ctxEst.shadowBlur = 0;

      if (n.tipo === "nicho") {
        ctxEst.fillStyle = "#ffffff";
        ctxEst.font = `700 ${Math.round(n.r * 0.6)}px Inter, sans-serif`;
        ctxEst.textAlign = "center";
        ctxEst.textBaseline = "middle";
        ctxEst.fillText(n.rotulo.charAt(0).toUpperCase(), n.x, n.y + 1);
      } else {
        ctxEst.fillStyle = CORES_ETAPA[n.etapa] || "#94a3b8";
        ctxEst.font = `${Math.round(n.r * 1.05)}px serif`;
        ctxEst.textAlign = "center";
        ctxEst.textBaseline = "middle";
        ctxEst.fillText("✦", n.x, n.y + 1);
      }

      ctxEst.fillStyle = "#334155";
      ctxEst.font = "600 12px Inter, sans-serif";
      ctxEst.textAlign = "center";
      ctxEst.textBaseline = "top";
      let rotulo = n.rotulo || "";
      if (rotulo.length > 22) rotulo = rotulo.slice(0, 20) + "…";
      ctxEst.fillText(rotulo, n.x, n.y + n.r + 5);
      if (n.tipo === "estrategia") {
        ctxEst.fillStyle = CORES_ETAPA[n.etapa] || "#94a3b8";
        ctxEst.font = "600 10px Inter, sans-serif";
        ctxEst.fillText(ETAPAS_EST[n.etapa] || "", n.x, n.y + n.r + 19);
      }
    });

    ctxEst.restore();
  }
  requestAnimationFrame(passoMapaEst);
}

function coordEst(e) {
  const rect = canvasEst.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left - mapaEst.tx) / mapaEst.zoom,
    y: (e.clientY - rect.top - mapaEst.ty) / mapaEst.zoom,
    telaX: e.clientX - rect.left,
    telaY: e.clientY - rect.top,
  };
}

function noEstEm(x, y) {
  for (let i = mapaEst.nos.length - 1; i >= 0; i--) {
    const n = mapaEst.nos[i];
    const dx = x - n.x;
    const dy = y - n.y;
    if (dx * dx + dy * dy <= (n.r + 6) * (n.r + 6)) return n;
  }
  return null;
}

canvasEst.addEventListener("mousedown", (e) => {
  const p = coordEst(e);
  const no = noEstEm(p.x, p.y);
  mapaEst.moveu = false;
  if (no) mapaEst.arrastando = no;
  else mapaEst.pan = { telaX: p.telaX, telaY: p.telaY, tx: mapaEst.tx, ty: mapaEst.ty };
});

window.addEventListener("mousemove", (e) => {
  if (mapaEst.arrastando) {
    const p = coordEst(e);
    mapaEst.arrastando.x = p.x;
    mapaEst.arrastando.y = p.y;
    mapaEst.arrastando.vx = 0;
    mapaEst.arrastando.vy = 0;
    mapaEst.moveu = true;
    return;
  }
  if (mapaEst.pan) {
    const rect = canvasEst.getBoundingClientRect();
    mapaEst.tx = mapaEst.pan.tx + (e.clientX - rect.left - mapaEst.pan.telaX);
    mapaEst.ty = mapaEst.pan.ty + (e.clientY - rect.top - mapaEst.pan.telaY);
    mapaEst.moveu = true;
    return;
  }
  if (document.getElementById("aba-estrategias").classList.contains("ativa")) {
    const p = coordEst(e);
    mapaEst.hover = noEstEm(p.x, p.y);
    canvasEst.style.cursor = mapaEst.hover ? "pointer" : "grab";
  }
});

window.addEventListener("mouseup", () => {
  if (mapaEst.arrastando && !mapaEst.moveu) selecionarNoEst(mapaEst.arrastando);
  mapaEst.arrastando = null;
  mapaEst.pan = null;
});

canvasEst.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvasEst.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const fator = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  const novoZoom = Math.min(3, Math.max(0.35, mapaEst.zoom * fator));
  mapaEst.tx = mx - (mx - mapaEst.tx) * (novoZoom / mapaEst.zoom);
  mapaEst.ty = my - (my - mapaEst.ty) * (novoZoom / mapaEst.zoom);
  mapaEst.zoom = novoZoom;
}, { passive: false });

function selecionarNoEst(no) {
  mapaEst.selecionado = no;
  const painel = document.getElementById("mapa-est-info");
  if (no.tipo === "nicho" && !no.dados) {
    painel.innerHTML = `
      <button class="mapa-info-fechar" title="Fechar">&times;</button>
      <div class="mapa-info-cabecalho"><h4>Estratégias sem nicho</h4></div>
      <div class="detalhe-info"><span class="rotulo">Dica</span><span class="valor">Edite cada estratégia e escolha um nicho para organizá-las no mapa.</span></div>
    `;
  } else if (no.tipo === "nicho") {
    const qtd = estado.estrategias.filter((e) => e.nicho_id === no.dados.id);
    const porEtapa = ETAPAS_ORDEM.map((et) => `${ETAPAS_EST[et]}: ${qtd.filter((e) => (e.etapa || "planejamento") === et).length}`).join(" · ");
    painel.innerHTML = `
      <button class="mapa-info-fechar" title="Fechar">&times;</button>
      <div class="mapa-info-cabecalho">
        <span class="cor-dot" style="background:${no.cor}"></span>
        <h4>${escapeHtml(no.rotulo)}</h4>
      </div>
      <div class="detalhe-info"><span class="rotulo">Estratégias</span><span class="valor">${qtd.length}</span></div>
      <div class="detalhe-info"><span class="rotulo">Por etapa</span><span class="valor">${porEtapa}</span></div>
    `;
  } else {
    const e = no.dados;
    const nicho = nichoDe(e);
    painel.innerHTML = `
      <button class="mapa-info-fechar" title="Fechar">&times;</button>
      <div class="mapa-info-cabecalho">
        <span class="cor-dot" style="background:${CORES_ETAPA[e.etapa || "planejamento"]}"></span>
        <h4>${escapeHtml(e.titulo)}</h4>
      </div>
      <div class="detalhe-info"><span class="rotulo">Nicho</span><span class="valor">${nicho ? escapeHtml(nicho.nome) : "Sem nicho"}</span></div>
      <div class="detalhe-info"><span class="rotulo">Tipo</span><span class="valor">${escapeHtml(e.tipo || "—")}</span></div>
      <div class="detalhe-info"><span class="rotulo">Etapa</span><span class="valor">${ETAPAS_EST[e.etapa || "planejamento"]}</span></div>
      ${e.conteudo ? `<div class="detalhe-descricao">${escapeHtml(e.conteudo)}</div>` : ""}
      <div class="modal-acoes" style="margin-top:10px">
        <button class="btn btn-secundario" id="btn-est-avancar">Avançar etapa →</button>
        <button class="btn btn-primario" id="btn-est-editar">Editar</button>
      </div>
    `;
    document.getElementById("btn-est-avancar").addEventListener("click", async () => {
      const atual = ETAPAS_ORDEM.indexOf(e.etapa || "planejamento");
      if (atual >= ETAPAS_ORDEM.length - 1) {
        mostrarToast("Já está na última etapa (Escalando).");
        return;
      }
      try {
        await api("/api/estrategias/" + e.id, { method: "PUT", corpo: JSON.stringify({ etapa: ETAPAS_ORDEM[atual + 1] }) });
        mostrarToast(`"${e.titulo}" avançou para ${ETAPAS_EST[ETAPAS_ORDEM[atual + 1]]}!`);
        await carregarEstrategias();
        selecionarNoEst(mapaEst.nos.find((n) => n.id === "est" + e.id) || no);
      } catch (err) {
        mostrarToast(err.message, true);
      }
    });
    document.getElementById("btn-est-editar").addEventListener("click", () => abrirModalEstrategia(e));
  }
  painel.classList.remove("oculto");
  painel.querySelector(".mapa-info-fechar").addEventListener("click", () => {
    painel.classList.add("oculto");
    mapaEst.selecionado = null;
  });
}

let editandoEstrategiaId = null;

function abrirModalEstrategia(est) {
  const form = document.getElementById("form-estrategia");
  form.reset();
  editandoEstrategiaId = null;
  document.getElementById("modal-estrategia-titulo").textContent = "Nova estratégia";
  const sel = document.getElementById("est-nicho");
  sel.innerHTML = '<option value="">Sem nicho</option>';
  estado.nichos.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = n.nome;
    sel.appendChild(opt);
  });
  if (est) {
    editandoEstrategiaId = est.id;
    document.getElementById("modal-estrategia-titulo").textContent = "Editar estratégia";
    document.getElementById("est-titulo").value = est.titulo || "";
    document.getElementById("est-nicho").value = est.nicho_id || "";
    document.getElementById("est-tipo").value = est.tipo || "";
    document.getElementById("est-etapa").value = est.etapa || "planejamento";
    document.getElementById("est-conteudo").value = est.conteudo || "";
  }
  document.getElementById("modal-estrategia").classList.remove("oculto");
}

document.getElementById("btn-nova-estrategia").addEventListener("click", () => abrirModalEstrategia());

document.getElementById("form-estrategia").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = {
    titulo: document.getElementById("est-titulo").value.trim(),
    nicho_id: document.getElementById("est-nicho").value || null,
    tipo: document.getElementById("est-tipo").value,
    etapa: document.getElementById("est-etapa").value,
    conteudo: document.getElementById("est-conteudo").value.trim(),
  };
  try {
    const url = editandoEstrategiaId ? "/api/estrategias/" + editandoEstrategiaId : "/api/estrategias";
    await api(url, { method: editandoEstrategiaId ? "PUT" : "POST", corpo: JSON.stringify(dados) });
    mostrarToast(editandoEstrategiaId ? "Estratégia atualizada!" : "Estratégia criada!");
    editandoEstrategiaId = null;
    document.getElementById("modal-estrategia").classList.add("oculto");
    await carregarEstrategias();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

document.getElementById("btn-novo-nicho").addEventListener("click", () => {
  document.getElementById("form-nicho").reset();
  document.getElementById("modal-nicho").classList.remove("oculto");
});

document.getElementById("form-nicho").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/api/nichos", {
      method: "POST",
      corpo: JSON.stringify({
        nome: document.getElementById("nic-nome").value.trim(),
        cor: document.getElementById("nic-cor").value,
      }),
    });
    mostrarToast("Nicho criado!");
    document.getElementById("modal-nicho").classList.add("oculto");
    await carregarNichos();
    await carregarEstrategias();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

document.querySelectorAll('input[name="est-view"]').forEach((r) => {
  r.addEventListener("change", () => {
    const ehMapa = viewEstrategias() === "mapa";
    document.getElementById("painel-mapa-estrategias").classList.toggle("oculto", !ehMapa);
    document.getElementById("view-kanban").classList.toggle("oculto", ehMapa);
    if (ehMapa) {
      construirMapaEstrategias();
      mapaEst.tx = canvasEst.clientWidth / 2;
      mapaEst.ty = canvasEst.clientHeight / 2;
      if (!mapaEst.rodando) lacoMapaEst();
    }
  });
});

document.getElementById("filtro-est-nicho").addEventListener("change", (e) => {
  estado.filtroEstNicho = e.target.value;
  renderizarEstrategias();
});

document.getElementById("busca-estrategias").addEventListener("input", (e) => {
  estado.buscaEstrategias = e.target.value.trim();
  renderizarEstrategias();
});

document.querySelector('.nav-item[data-aba="estrategias"]').addEventListener("click", () => {
  construirMapaEstrategias();
  mapaEst.tx = canvasEst.clientWidth / 2;
  mapaEst.ty = canvasEst.clientHeight / 2;
  if (!mapaEst.rodando && viewEstrategias() === "mapa") lacoMapaEst();
});

async function organizarEstrategiasSozinho() {
  const regras = [
    { etapa: "escalando", rx: /escal|roi\b|lucro consistente|campanha rodando|funcionando bem/i },
    { etapa: "validada", rx: /result|vendeu|vendas|convers|valid|funcionou|deu certo/i },
    { etapa: "teste", rx: /test|experiment|tentar|validar|piloto|experimentar/i },
  ];
  let movidas = 0;
  for (const e of estado.estrategias) {
    const texto = (e.titulo + " " + (e.conteudo || "")).toLowerCase();
    const atualIdx = ETAPAS_ORDEM.indexOf(e.etapa || "planejamento");
    let sugerida = null;
    for (const r of regras) {
      if (r.rx.test(texto)) {
        sugerida = r.etapa;
        break;
      }
    }
    if (sugerida && ETAPAS_ORDEM.indexOf(sugerida) > atualIdx) {
      try {
        await api("/api/estrategias/" + e.id, { method: "PUT", corpo: JSON.stringify({ etapa: sugerida }) });
        movidas++;
      } catch (err) {
        /* mantém a original em caso de falha */
      }
    }
  }
  await carregarEstrategias();
  mostrarToast(movidas > 0 ? `${movidas} estratégia(s) reorganizada(s) pela análise do conteúdo!` : "Tudo já está na etapa ideal.");
}

document.getElementById("btn-organizar-estrategias").addEventListener("click", organizarEstrategiasSozinho);

async function carregarIaConfig() {
  try {
    const { json } = await api("/api/ia/config");
    document.getElementById("ia-provedor").value = json.provedor || "desativada";
    document.getElementById("ia-modelo").value = json.modelo || "";
    const st = document.getElementById("ia-status");
    if (json.provedor && json.provedor !== "desativada" && json.tem_chave) {
      st.innerHTML = `<span class="tag tag-receita">Ativa (${escapeHtml(json.provedor)}${json.chave_mascarada ? " · " + escapeHtml(json.chave_mascarada) : ""})</span>`;
    } else {
      st.innerHTML = '<span class="tag tag-alugado">Desativada</span>';
    }
  } catch (e) {
    /* mantém valores padrão */
  }
}

document.getElementById("form-ia-config").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/api/ia/config", {
      method: "POST",
      corpo: JSON.stringify({
        provedor: document.getElementById("ia-provedor").value,
        api_key: document.getElementById("ia-chave").value.trim(),
        modelo: document.getElementById("ia-modelo").value.trim(),
      }),
    });
    document.getElementById("ia-chave").value = "";
    mostrarToast("Configuração da IA salva!");
    await carregarIaConfig();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

document.getElementById("btn-organizar-ia").addEventListener("click", async () => {
  if (!estado.estrategias.length) {
    mostrarToast("Não há estratégias para organizar.", true);
    return;
  }
  if (!(await confirmar(
    "A IA externa vai receber a lista das suas estratégias (títulos, nichos e etapas) para sugerir a organização.\n\nDeseja continuar?",
    "Organizar com IA"
  ))) return;
  mostrarToast("Enviando para a IA, aguarde...");
  try {
    const { json } = await api("/api/ia/organizar", { method: "POST" });
    await carregarEstrategias();
    if (json.aplicadas && json.aplicadas.length) {
      mostrarToast(json.mensagem);
      const detalhes = json.aplicadas
        .slice(0, 5)
        .map((a) => `• ${a.titulo} → ${ETAPAS_EST[a.etapa] || a.etapa}`)
        .join("\n");
      setTimeout(() => mostrarToast(detalhes + (json.aplicadas.length > 5 ? `\n…e mais ${json.aplicadas.length - 5}` : "")), 600);
    } else {
      mostrarToast(json.mensagem || "A IA analisou e não sugeriu mudanças.");
    }
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

document.getElementById("btn-sair").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" });
  window.location.href = "/login.html";
});

function escapeHtml(texto) {
  const div = document.createElement("div");
  div.textContent = texto == null ? "" : String(texto);
  return div.innerHTML;
}

function lucroRigDia(r) {
  const receita = Number(r.producao_dia || 0) * Number(r.preco_moeda || 0);
  const custo = (Number(r.potencia_w || 0) / 1000) * 24 * Number(r.tarifa_kwh || 0);
  return { receita, custo, lucro: receita - custo };
}

async function carregarCripto() {
  const { json } = await api("/api/cripto");
  estado.cripto = json;
  renderizarCripto();
}

async function carregarRigs() {
  const { json } = await api("/api/rigs");
  estado.rigs = json;
  renderizarRigs();
}

async function carregarCanais() {
  const { json } = await api("/api/canais");
  estado.canais = json;
  renderizarCanais();
}

function renderizarCripto() {
  const tbody = document.getElementById("tabela-cripto");
  const vazio = document.getElementById("vazio-cripto");
  tbody.innerHTML = "";
  vazio.classList.toggle("oculto", estado.cripto.length > 0);

  let total = 0;
  let investido = 0;
  estado.cripto.forEach((c) => {
    const qtd = Number(c.quantidade || 0);
    const valTotal = qtd * Number(c.preco_atual || 0);
    const lucro = valTotal - qtd * Number(c.preco_medio || 0);
    total += valTotal;
    investido += qtd * Number(c.preco_medio || 0);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${escapeHtml(c.moeda)}</strong>${c.corretora ? ` <span class="texto-mutado">· ${escapeHtml(c.corretora)}</span>` : ""}${badgeNegocioVinculado(c.negocio_id)}</td>
      <td class="alinhar-direita">${qtd}</td>
      <td class="alinhar-direita">${Number(c.preco_medio) > 0 ? fmtMoeda.format(c.preco_medio) : "—"}</td>
      <td class="alinhar-direita">${Number(c.preco_atual) > 0 ? fmtMoeda.format(c.preco_atual) : "—"}</td>
      <td class="alinhar-direita">${fmtMoeda.format(valTotal)}</td>
      <td class="alinhar-direita ${lucro >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(lucro)}</td>
      <td class="alinhar-direita"><button class="btn-icon cripto-editar" data-id="${c.id}" title="Editar">✎</button> <button class="btn-icon cripto-excluir" data-id="${c.id}" title="Excluir">&times;</button></td>
    `;
    tbody.appendChild(tr);
  });

  const lucroTotal = total - investido;
  const pct = investido > 0 ? (lucroTotal / investido) * 100 : 0;
  document.getElementById("cri-total").textContent = fmtMoeda.format(total);
  const elLucro = document.getElementById("cri-lucro");
  elLucro.textContent = fmtMoeda.format(lucroTotal);
  elLucro.className = "cartao-valor " + (lucroTotal >= 0 ? "valor-positivo" : "valor-negativo");
  document.getElementById("cri-lucro-pct").textContent = (lucroTotal >= 0 ? "+" : "") + fmtPct.format(pct) + "%";
  document.getElementById("cri-qtd").textContent = estado.cripto.length + " / " + estado.rigs.length;

  tbody.querySelectorAll(".cripto-editar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = estado.cripto.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (c) abrirModalCripto(c);
    });
  });
  tbody.querySelectorAll(".cripto-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirCripto(parseInt(btn.dataset.id, 10)));
  });
}

function renderizarRigs() {
  const tbody = document.getElementById("tabela-rigs");
  const vazio = document.getElementById("vazio-rigs");
  tbody.innerHTML = "";
  vazio.classList.toggle("oculto", estado.rigs.length > 0);

  let lucroDiaTotal = 0;
  estado.rigs.forEach((r) => {
    const calc = lucroRigDia(r);
    lucroDiaTotal += calc.lucro;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${escapeHtml(r.nome)}</strong>${badgeNegocioVinculado(r.negocio_id)}</td>
      <td>${r.moeda ? `<span class="tag tag-segmento">${escapeHtml(r.moeda)}</span>` : '<span class="texto-mutado">—</span>'}</td>
      <td class="alinhar-direita">${r.hashrate ? escapeHtml(String(r.hashrate)) + (r.hashrate_unidade ? " " + escapeHtml(r.hashrate_unidade) : "") : "—"}</td>
      <td class="alinhar-direita">${Number(r.potencia_w) > 0 ? escapeHtml(String(r.potencia_w)) + " W" : "—"}</td>
      <td class="alinhar-direita">${Number(r.producao_dia) > 0 ? escapeHtml(String(r.producao_dia)) + (r.moeda ? " " + escapeHtml(r.moeda) : "") : "—"}</td>
      <td class="alinhar-direita ${calc.lucro >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(calc.lucro)}</td>
      <td class="alinhar-direita"><button class="btn-icon rig-editar" data-id="${r.id}" title="Editar">✎</button> <button class="btn-icon rig-excluir" data-id="${r.id}" title="Excluir">&times;</button></td>
    `;
    tbody.appendChild(tr);
  });

  const el = document.getElementById("rig-lucro-dia");
  el.textContent = fmtMoeda.format(lucroDiaTotal);
  el.className = "cartao-valor " + (lucroDiaTotal >= 0 ? "valor-positivo" : "valor-negativo");
  document.getElementById("cri-qtd").textContent = estado.cripto.length + " / " + estado.rigs.length;

  tbody.querySelectorAll(".rig-editar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const r = estado.rigs.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (r) abrirModalRig(r);
    });
  });
  tbody.querySelectorAll(".rig-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirRig(parseInt(btn.dataset.id, 10)));
  });
}

function renderizarCanais() {
  const container = document.getElementById("lista-canais");
  const vazio = document.getElementById("vazio-canais");
  container.innerHTML = "";
  vazio.classList.toggle("oculto", estado.canais.length > 0);

  let inscritos = 0;
  let receita = 0;
  let rpmSoma = 0;
  let rpmQtd = 0;
  estado.canais.forEach((c) => {
    inscritos += Number(c.inscritos || 0);
    receita += Number(c.receita_mensal || 0);
    if (Number(c.rpm) > 0) {
      rpmSoma += Number(c.rpm);
      rpmQtd++;
    }
    const card = document.createElement("div");
    card.className = "cartao-canal";
    card.innerHTML = `
      <div class="canal-topo">
        <div class="canal-icone">📺</div>
        <div>
          <div class="canal-nome">${escapeHtml(c.nome)}</div>
          <div class="canal-sub">${c.plataforma ? escapeHtml(c.plataforma) : "Plataforma —"}${c.formato ? " · " + escapeHtml(c.formato) : ""}</div>
          ${badgeNegocioVinculado(c.negocio_id)}
        </div>
      </div>
      <div class="canal-stats">
        <div class="negocio-stat">
          <div class="rotulo">Inscritos</div>
          <div class="valor">${Number(c.inscritos || 0).toLocaleString("pt-BR")}</div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">RPM</div>
          <div class="valor">${Number(c.rpm) > 0 ? fmtMoeda.format(c.rpm) : "—"}</div>
        </div>
        <div class="negocio-stat">
          <div class="rotulo">Receita/mês</div>
          <div class="valor valor-positivo">${Number(c.receita_mensal) > 0 ? fmtMoeda.format(c.receita_mensal) : "—"}</div>
        </div>
      </div>
      ${c.link ? `<a class="canal-link" href="${escapeHtml(c.link)}" target="_blank" rel="noopener">Abrir canal ↗</a>` : ""}
      <div class="negocio-botoes" style="margin-top:10px">
        <button class="negocio-editar card-editar canal-editar" data-id="${c.id}">Editar</button>
        <button class="negocio-excluir canal-excluir" data-id="${c.id}">Excluir</button>
      </div>
    `;
    container.appendChild(card);
  });

  document.getElementById("can-total").textContent = estado.canais.length;
  document.getElementById("can-inscritos").textContent = inscritos.toLocaleString("pt-BR");
  document.getElementById("can-receita").textContent = fmtMoeda.format(receita);
  document.getElementById("can-rpm").textContent = rpmQtd > 0 ? fmtMoeda.format(rpmSoma / rpmQtd) : "R$ 0,00";

  container.querySelectorAll(".canal-editar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = estado.canais.find((x) => x.id === parseInt(btn.dataset.id, 10));
      if (c) abrirModalCanal(c);
    });
  });
  container.querySelectorAll(".canal-excluir").forEach((btn) => {
    btn.addEventListener("click", () => excluirCanal(parseInt(btn.dataset.id, 10)));
  });
}

let editandoCriptoId = null;
let editandoRigId = null;
let editandoCanalId = null;

function preencherSelectNegocioVinculo(selectId, valorAtual) {
  const sel = document.getElementById(selectId);
  sel.innerHTML = '<option value="">Nenhum</option>';
  estado.negocios.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n.id;
    opt.textContent = n.nome;
    if (valorAtual && String(valorAtual) === String(n.id)) opt.selected = true;
    sel.appendChild(opt);
  });
}

function nomeNegocioVinculado(id) {
  if (!id) return "";
  const n = estado.negocios.find((x) => String(x.id) === String(id));
  return n ? n.nome : "";
}

function badgeNegocioVinculado(id) {
  const nome = nomeNegocioVinculado(id);
  return nome ? `<div class="texto-mutado vinc-negocio-badge">&#127970; ${escapeHtml(nome)}</div>` : "";
}

function abrirModalCripto(c) {
  document.getElementById("form-cripto").reset();
  editandoCriptoId = null;
  document.getElementById("modal-cripto-titulo").textContent = "Adicionar moeda";
  preencherSelectNegocioVinculo("cri-negocio", c ? c.negocio_id : null);
  if (c) {
    editandoCriptoId = c.id;
    document.getElementById("modal-cripto-titulo").textContent = "Editar " + c.moeda;
    document.getElementById("cri-moeda").value = c.moeda || "";
    document.getElementById("cri-corretora").value = c.corretora || "";
    document.getElementById("cri-qtd").value = c.quantidade ?? "";
    document.getElementById("cri-preco-medio").value = Number(c.preco_medio) > 0 ? c.preco_medio : "";
    document.getElementById("cri-preco-atual").value = Number(c.preco_atual) > 0 ? c.preco_atual : "";
    document.getElementById("cri-observacoes").value = c.observacoes || "";
  }
  document.getElementById("modal-cripto").classList.remove("oculto");
}

function abrirModalRig(r) {
  document.getElementById("form-rig").reset();
  editandoRigId = null;
  document.getElementById("modal-rig-titulo").textContent = "Nova rig";
  preencherSelectNegocioVinculo("rig-negocio", r ? r.negocio_id : null);
  if (r) {
    editandoRigId = r.id;
    document.getElementById("modal-rig-titulo").textContent = "Editar rig";
    document.getElementById("rig-nome").value = r.nome || "";
    document.getElementById("rig-moeda").value = r.moeda || "";
    document.getElementById("rig-hashrate").value = Number(r.hashrate) > 0 ? r.hashrate : "";
    document.getElementById("rig-hashrate-unidade").value = r.hashrate_unidade || "";
    document.getElementById("rig-potencia").value = Number(r.potencia_w) > 0 ? r.potencia_w : "";
    document.getElementById("rig-tarifa").value = Number(r.tarifa_kwh) > 0 ? r.tarifa_kwh : "";
    document.getElementById("rig-producao").value = Number(r.producao_dia) > 0 ? r.producao_dia : "";
    document.getElementById("rig-preco").value = Number(r.preco_moeda) > 0 ? r.preco_moeda : "";
    document.getElementById("rig-observacoes").value = r.observacoes || "";
  }
  document.getElementById("modal-rig").classList.remove("oculto");
}

function abrirModalCanal(c) {
  document.getElementById("form-canal").reset();
  editandoCanalId = null;
  document.getElementById("modal-canal-titulo").textContent = "Novo canal";
  preencherSelectNegocioVinculo("can-negocio", c ? c.negocio_id : null);
  if (c) {
    editandoCanalId = c.id;
    document.getElementById("modal-canal-titulo").textContent = "Editar canal";
    document.getElementById("can-nome").value = c.nome || "";
    document.getElementById("can-plataforma").value = c.plataforma || "";
    document.getElementById("can-formato").value = c.formato || "";
    document.getElementById("can-inscritos").value = Number(c.inscritos) > 0 ? c.inscritos : "";
    document.getElementById("can-rpm").value = Number(c.rpm) > 0 ? c.rpm : "";
    document.getElementById("can-receita").value = Number(c.receita_mensal) > 0 ? c.receita_mensal : "";
    document.getElementById("can-link").value = c.link || "";
    document.getElementById("can-observacoes").value = c.observacoes || "";
  }
  document.getElementById("modal-canal").classList.remove("oculto");
}

document.getElementById("btn-novo-cripto").addEventListener("click", () => abrirModalCripto());
document.getElementById("btn-nova-rig").addEventListener("click", () => abrirModalRig());
document.getElementById("btn-novo-canal").addEventListener("click", () => abrirModalCanal());

document.getElementById("form-cripto").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = {
    moeda: document.getElementById("cri-moeda").value.trim(),
    corretora: document.getElementById("cri-corretora").value.trim(),
    quantidade: document.getElementById("cri-qtd").value,
    preco_medio: document.getElementById("cri-preco-medio").value,
    preco_atual: document.getElementById("cri-preco-atual").value,
    observacoes: document.getElementById("cri-observacoes").value.trim(),
    negocio_id: document.getElementById("cri-negocio").value || null,
  };
  try {
    const url = editandoCriptoId ? "/api/cripto/" + editandoCriptoId : "/api/cripto";
    await api(url, { method: editandoCriptoId ? "PUT" : "POST", corpo: JSON.stringify(dados) });
    mostrarToast(editandoCriptoId ? "Ativo atualizado!" : "Moeda adicionada!");
    editandoCriptoId = null;
    document.getElementById("modal-cripto").classList.add("oculto");
    await carregarCripto();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

document.getElementById("form-rig").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = {
    nome: document.getElementById("rig-nome").value.trim(),
    moeda: document.getElementById("rig-moeda").value.trim(),
    hashrate: document.getElementById("rig-hashrate").value,
    hashrate_unidade: document.getElementById("rig-hashrate-unidade").value,
    potencia_w: document.getElementById("rig-potencia").value,
    tarifa_kwh: document.getElementById("rig-tarifa").value,
    producao_dia: document.getElementById("rig-producao").value,
    preco_moeda: document.getElementById("rig-preco").value,
    observacoes: document.getElementById("rig-observacoes").value.trim(),
    negocio_id: document.getElementById("rig-negocio").value || null,
  };
  try {
    const url = editandoRigId ? "/api/rigs/" + editandoRigId : "/api/rigs";
    await api(url, { method: editandoRigId ? "PUT" : "POST", corpo: JSON.stringify(dados) });
    mostrarToast(editandoRigId ? "Rig atualizada!" : "Rig cadastrada!");
    editandoRigId = null;
    document.getElementById("modal-rig").classList.add("oculto");
    await carregarRigs();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

document.getElementById("form-canal").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = {
    nome: document.getElementById("can-nome").value.trim(),
    plataforma: document.getElementById("can-plataforma").value,
    formato: document.getElementById("can-formato").value,
    inscritos: document.getElementById("can-inscritos").value,
    rpm: document.getElementById("can-rpm").value,
    receita_mensal: document.getElementById("can-receita").value,
    link: document.getElementById("can-link").value.trim(),
    observacoes: document.getElementById("can-observacoes").value.trim(),
    negocio_id: document.getElementById("can-negocio").value || null,
  };
  try {
    const url = editandoCanalId ? "/api/canais/" + editandoCanalId : "/api/canais";
    await api(url, { method: editandoCanalId ? "PUT" : "POST", corpo: JSON.stringify(dados) });
    mostrarToast(editandoCanalId ? "Canal atualizado!" : "Canal cadastrado!");
    editandoCanalId = null;
    document.getElementById("modal-canal").classList.add("oculto");
    await carregarCanais();
  } catch (err) {
    mostrarToast(err.message, true);
  }
});

async function excluirCripto(id) {
  const c = estado.cripto.find((x) => x.id === id);
  if (!c) return;
  if (!(await confirmar(`Remover ${c.moeda} da carteira?`))) return;
  try {
    await api("/api/cripto/" + id, { method: "DELETE" });
    mostrarToast("Ativo removido.");
    await carregarCripto();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

async function excluirRig(id) {
  const r = estado.rigs.find((x) => x.id === id);
  if (!r) return;
  if (!(await confirmar(`Excluir a rig "${r.nome}"?`))) return;
  try {
    await api("/api/rigs/" + id, { method: "DELETE" });
    mostrarToast("Rig excluída.");
    await carregarRigs();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

async function excluirCanal(id) {
  const c = estado.canais.find((x) => x.id === id);
  if (!c) return;
  if (!(await confirmar(`Excluir o canal "${c.nome}"?`))) return;
  try {
    await api("/api/canais/" + id, { method: "DELETE" });
    mostrarToast("Canal excluído.");
    await carregarCanais();
  } catch (e) {
    mostrarToast(e.message, true);
  }
}

async function checarSessao() {
  const { json } = await api("/api/me");
  if (json.autenticado) {
    iniciar();
  } else {
    window.location.href = "/login.html";
  }
}

document.getElementById("busca-negocios").addEventListener("input", (e) => {
  estado.buscaNegocios = e.target.value.trim();
  renderizarNegocios();
});

document.getElementById("busca-transacoes").addEventListener("input", (e) => {
  estado.buscaTransacoes = e.target.value.trim();
  renderizarTransacoes();
});

document.getElementById("busca-funcionarios").addEventListener("input", (e) => {
  estado.buscaFuncionarios = e.target.value.trim();
  renderizarFuncionarios();
});

document.getElementById("busca-veiculos").addEventListener("input", (e) => {
  estado.buscaVeiculos = e.target.value.trim();
  renderizarVeiculos();
});

document.getElementById("busca-reunioes").addEventListener("input", (e) => {
  estado.buscaReunioes = e.target.value.trim();
  renderizarReunioes();
});

document.getElementById("busca-investimentos").addEventListener("input", (e) => {
  estado.buscaInvestimentos = e.target.value.trim();
  renderizarInvestimentos();
});

document.getElementById("busca-contatos").addEventListener("input", (e) => {
  estado.buscaContatos = e.target.value.trim();
  renderizarContatos();
});

document.getElementById("filtro-relacao").addEventListener("change", (e) => {
  estado.filtroRelacao = e.target.value;
  renderizarContatos();
});

function renderizarOperacoes() {
  const totalNeg = estado.negocios.length;
  const ativos = estado.negocios.filter((n) => n.status !== "inativo").length;
  const totalOps = estado.transacoes.length;
  const receitas = estado.transacoes.filter((t) => t.tipo === "receita").length;
  const volume = estado.transacoes.reduce((s, t) => s + Number(t.valor || 0), 0);
  const ticket = totalOps ? volume / totalOps : 0;
  document.getElementById("op-total-negocios").textContent = totalNeg;
  document.getElementById("op-negocios-ativos").textContent = ativos + " ativos";
  document.getElementById("op-total-operacoes").textContent = totalOps;
  document.getElementById("op-operacoes-receitas").textContent = receitas + " receitas";
  document.getElementById("op-volume").textContent = fmtMoeda.format(volume);
  document.getElementById("op-ticket").textContent = fmtMoeda.format(ticket);

  const tbodyResumo = document.getElementById("tabela-operacoes-resumo");
  tbodyResumo.innerHTML = "";
  estado.negocios.forEach((n) => {
    const ops = estado.transacoes.filter((t) => String(t.negocio_id) === String(n.id));
    const rec = ops.filter((t) => t.tipo === "receita").reduce((s, t) => s + Number(t.valor || 0), 0);
    const desp = ops.filter((t) => t.tipo === "despesa").reduce((s, t) => s + Number(t.valor || 0), 0);
    const saldo = rec - desp;
    const investido = estado.investimentos
      .filter((i) => String(i.negocio_id) === String(n.id))
      .reduce((s, i) => s + Number(i.valor_investido || 0), 0);
    const qtdInv = estado.investimentos.filter((i) => String(i.negocio_id) === String(n.id)).length;
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${escapeHtml(n.nome)}</td><td><span class="tag tag-${n.tipo}">${TIPOS_LABEL[n.tipo]}</span></td><td class="alinhar-direita">${ops.length}</td><td class="alinhar-direita valor-positivo">${fmtMoeda.format(rec)}</td><td class="alinhar-direita valor-negativo">${fmtMoeda.format(desp)}</td><td class="alinhar-direita">${qtdInv ? fmtMoeda.format(investido) : '<span class="texto-mutado">—</span>'}</td><td class="alinhar-direita ${saldo >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(saldo)}</td>`;
    tbodyResumo.appendChild(tr);
  });
  const opsGeral = estado.transacoes.filter((t) => !t.negocio_id);
  if (opsGeral.length) {
    const recG = opsGeral.filter((t) => t.tipo === "receita").reduce((s, t) => s + Number(t.valor || 0), 0);
    const despG = opsGeral.filter((t) => t.tipo === "despesa").reduce((s, t) => s + Number(t.valor || 0), 0);
    const tr = document.createElement("tr");
    tr.innerHTML = `<td><em>Geral (sem negócio)</em></td><td><span class="tag">Geral</span></td><td class="alinhar-direita">${opsGeral.length}</td><td class="alinhar-direita valor-positivo">${fmtMoeda.format(recG)}</td><td class="alinhar-direita valor-negativo">${fmtMoeda.format(despG)}</td><td class="alinhar-direita ${recG - despG >= 0 ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(recG - despG)}</td>`;
    tbodyResumo.appendChild(tr);
  }

  const tbody = document.getElementById("tabela-operacoes");
  const vazio = document.getElementById("vazio-operacoes");
  const filtroNeg = document.getElementById("filtro-op-negocio").value;
  const filtroTipo = document.getElementById("filtro-op-tipo").value;
  const termo = (estado.buscaOperacoes || "").toLowerCase();
  let lista = estado.transacoes.slice().sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  if (filtroNeg) lista = lista.filter((t) => String(t.negocio_id) === String(filtroNeg));
  if (filtroTipo) lista = lista.filter((t) => t.tipo === filtroTipo);
  if (termo) lista = lista.filter((t) => (t.descricao + " " + t.categoria + " " + (t.data || "")).toLowerCase().includes(termo));
  tbody.innerHTML = "";
  vazio.classList.toggle("oculto", lista.length > 0);
  lista.forEach((t) => {
    const neg = estado.negocios.find((n) => String(n.id) === String(t.negocio_id));
    const cliente = estado.contatos.find((c) => String(c.id) === String(t.contato_id));
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${formatarData(t.data)}</td><td>${neg ? escapeHtml(neg.nome) : '<span class="texto-mutado">Geral</span>'}</td><td><span class="tag tag-${t.tipo}">${t.tipo === "receita" ? "Receita" : "Despesa"}</span></td><td>${escapeHtml(t.categoria)}</td><td>${cliente ? escapeHtml(cliente.nome) : '<span class="texto-mutado">—</span>'}</td><td>${escapeHtml(t.descricao) || "&mdash;"}</td><td class="alinhar-direita ${t.tipo === "receita" ? "valor-positivo" : "valor-negativo"}">${fmtMoeda.format(t.valor)}</td>`;
    tbody.appendChild(tr);
  });
}

document.getElementById("busca-operacoes").addEventListener("input", (e) => {
  estado.buscaOperacoes = e.target.value.trim();
  renderizarOperacoes();
});
document.getElementById("filtro-op-negocio").addEventListener("change", renderizarOperacoes);
document.getElementById("filtro-op-tipo").addEventListener("change", renderizarOperacoes);
document.getElementById("btn-operacoes-csv").addEventListener("click", () => {
  window.location.href = "/api/exportar/transacoes";
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const confirmarModal = document.getElementById("modal-confirmar");
  if (!confirmarModal.classList.contains("oculto")) {
    document.getElementById("confirmar-cancelar").click();
    return;
  }
  document.querySelectorAll(".modal-backdrop:not(.oculto)").forEach((m) => m.classList.add("oculto"));
});

document.querySelectorAll("form").forEach((form) => {
  form.addEventListener("invalid", (e) => {
    const campo = e.target.closest(".campo");
    if (campo) campo.classList.add("invalido");
  }, true);

  form.querySelectorAll("input, select, textarea").forEach((el) => {
    el.addEventListener("input", () => {
      const campo = el.closest(".campo");
      if (campo) campo.classList.remove("invalido");
    });
  });
});

checarSessao();
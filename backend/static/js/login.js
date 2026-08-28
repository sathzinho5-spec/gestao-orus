const formLogin = document.getElementById("form-login");
const formCadastro = document.getElementById("form-cadastro");
const tabLogin = document.getElementById("tab-login");
const tabCadastro = document.getElementById("tab-cadastro");
const mensagem = document.getElementById("login-mensagem");

function mostrarErro(texto) {
  mensagem.textContent = texto;
  mensagem.className = "mensagem erro";
}

function mostrarOk(texto) {
  mensagem.textContent = texto;
  mensagem.className = "mensagem ok";
}

tabLogin.addEventListener("click", () => {
  tabLogin.classList.add("ativa");
  tabCadastro.classList.remove("ativa");
  formLogin.classList.remove("oculto");
  formCadastro.classList.add("oculto");
  mensagem.className = "mensagem";
});

tabCadastro.addEventListener("click", () => {
  tabCadastro.classList.add("ativa");
  tabLogin.classList.remove("ativa");
  formCadastro.classList.remove("oculto");
  formLogin.classList.add("oculto");
  mensagem.className = "mensagem";
});

async function enviar(url, dados) {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  const json = await resp.json();
  return { status: resp.status, json };
}

formLogin.addEventListener("submit", async (e) => {
  e.preventDefault();
  const { status, json } = await enviar("/api/login", {
    username: document.getElementById("login-usuario").value.trim(),
    senha: document.getElementById("login-senha").value,
  });
  if (status === 200) {
    mostrarOk("Entrando...");
    window.location.href = "/";
  } else {
    mostrarErro(json.erro || "Erro ao entrar.");
  }
});

formCadastro.addEventListener("submit", async (e) => {
  e.preventDefault();
  const { status, json } = await enviar("/api/registrar", {
    nome: document.getElementById("cad-nome").value.trim(),
    username: document.getElementById("cad-usuario").value.trim(),
    senha: document.getElementById("cad-senha").value,
  });
  if (status === 200 || status === 201) {
    mostrarOk(json.mensagem);
    tabLogin.click();
    document.getElementById("login-usuario").value = document.getElementById("cad-usuario").value.trim();
    document.getElementById("login-senha").value = "";
    document.getElementById("cad-senha").value = "";
  } else {
    mostrarErro(json.erro || "Erro ao cadastrar.");
  }
});
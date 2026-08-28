# Gestor de Negócios e Contabilidades

Aplicativo desktop para administrar negócios **digitais** e **físicos**, com gestão financeira completa e login individual por usuário.

## Tecnologias

- **Python + Flask** — servidor backend e API
- **SQLite** — banco de dados local (arquivo `data/gestor.db`)
- **Electron** — janela do aplicativo desktop
- **HTML/CSS/JS** — interface em português brasileiro

## Funcionalidades

- **Login por usuário**: cada usuário tem usuário e senha próprios; os dados são separados por conta
- **Cadastro de conta**: qualquer usuário pode criar uma conta pelo próprio sistema
- **Negócios**: cadastre negócios digitais (com plataforma) e físicos (com endereço e cidade), segmento, investimento inicial e descrição
- **Gestão financeira**: registre receitas e despesas por negócio, com categoria, data e valor
- **Dashboard**: receitas, despesas, saldo, lucratividade, desempenho por negócio e resumo por categoria
- **Filtros**: veja as transações por mês, por negócio ou por tipo

## Como executar

### 1. Instalar o Python e o Flask

Requisito: Python 3.10+ instalado e disponível no PATH.

```bash
pip install -r backend\requirements.txt
```

### 2. Instalar o Electron

```bash
cd electron
npm install
```

### 3. Iniciar o aplicativo

```bash
cd electron
npm start
```

A janela do aplicativo abre direto na tela de login.

> Também dá para abrir só no navegador: `python backend\app.py` e acessar `http://127.0.0.1:5000`.

## Estrutura

```
gestor de negocios e contabilidades/
├── backend/
│   ├── app.py          # API e autenticação
│   ├── database.py     # banco SQLite
│   ├── requirements.txt
│   └── static/         # interface (HTML/CSS/JS)
├── electron/
│   ├── main.js         # janela do desktop + inicia o backend
│   ├── preload.js
│   └── package.json
└── data/               # criado automaticamente (banco de dados)
```

## Contas

Crie uma conta na tela de login (aba **Criar conta**). Cada conta é independente — os negócios e transações ficam restritos ao usuário logado.

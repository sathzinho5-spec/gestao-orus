import os
import io
import csv
import json
import calendar
import unicodedata
from functools import wraps
from datetime import datetime, timedelta
from flask import Flask, jsonify, request, session, send_from_directory, Response, g
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from dotenv import load_dotenv

# Carrega variaveis de ambiente do .env
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env"))

from database import init_db, get_connection, now
from validation import (validar, LoginSchema, RegistrarSchema, NegocioSchema,
                        TransacaoSchema, FuncionarioSchema, VeiculoSchema,
                        ContatoSchema, InvestimentoSchema, ReuniaoSchema,
                        ConfiguracaoSchema)
from pagination import get_pagination_params, paginated_response
from csrf import gerar_csrf_token, validar_csrf
from utils import *
from blueprints.auth import auth_bp

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
DATA_DIR = os.path.join(BASE_DIR, "..", "data")
FOTOS_DIR = os.path.join(DATA_DIR, "fotos")
ANEXOS_DIR = os.path.join(DATA_DIR, "anexos")
ALLOWED_ANEXO = {"pdf", "png", "jpg", "jpeg", "webp"}

# Configuracoes de seguranca via .env
SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-insecure-key-change-me")
SESSION_TIMEOUT_MINUTES = int(os.getenv("SESSION_TIMEOUT_MINUTES", "30"))
MAX_LOGIN_ATTEMPTS = int(os.getenv("MAX_LOGIN_ATTEMPTS", "5"))
LOCKOUT_MINUTES = int(os.getenv("LOCKOUT_MINUTES", "15"))

app = Flask(__name__, static_folder=STATIC_DIR)
app.secret_key = SECRET_KEY

app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(minutes=SESSION_TIMEOUT_MINUTES)

# Blueprint de autenticacao
app.register_blueprint(auth_bp)

def _check_rate_limit(key):
    """Mantido por compatibilidade: a logica vive no blueprint de auth."""
    return False, 0

# Headers de seguranca
@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    # CSP
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline' 'unsafe-eval'; "
        "style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; "
        "font-src 'self'; "
        "connect-src 'self'; "
        "frame-ancestors 'none'; "
        "base-uri 'self'; "
        "form-action 'self'"
    )
    return response

# Timeout de sessao por inatividade
@app.before_request
def check_session_timeout():
    if "user_id" in session:
        last_activity = session.get("last_activity")
        if last_activity:
            try:
                last = datetime.fromisoformat(last_activity)
                if datetime.now() - last > timedelta(minutes=SESSION_TIMEOUT_MINUTES):
                    session.clear()
                    return jsonify({"erro": "Sessao expirada por inatividade."}), 401
            except (ValueError, TypeError):
                pass
        session["last_activity"] = datetime.now().isoformat()
        session.permanent = True

# Protecao CSRF em requisicoes mutantes da API
CSRF_EXEMPT = {"/api/login", "/api/registrar"}

@app.before_request
def csrf_protect():
    if app.config.get("TESTING"):
        return None
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return None
    if request.path in CSRF_EXEMPT:
        return None
    if request.path.startswith("/api/") and not validar_csrf():
        return jsonify({"erro": "Token CSRF invalido ou ausente. Recarregue a pagina."}), 403
    return None

@app.route("/")
def index():
    return send_from_directory(STATIC_DIR, "index.html")

@app.route("/<path:path>")
def static_files(path):
    return send_from_directory(STATIC_DIR, path)

@app.route("/api/negocios", methods=["GET"])
@login_required
def listar_negocios():
    page, per_page, offset = get_pagination_params()
    conn = get_connection()
    total = conn.execute(
        "SELECT COUNT(*) AS c FROM negocios WHERE user_id = ?",
        (session["user_id"],),
    ).fetchone()["c"]
    rows = conn.execute(
        """SELECT n.*,
                  (SELECT COUNT(*) FROM transacoes t WHERE t.negocio_id = n.id AND t.tipo = 'receita') AS qtd_receitas,
                  (SELECT COUNT(*) FROM transacoes t WHERE t.negocio_id = n.id AND t.tipo = 'despesa') AS qtd_despesas,
                  (SELECT COUNT(*) FROM transacoes t WHERE t.negocio_id = n.id) AS qtd_transacoes,
                  COALESCE((SELECT SUM(t.valor) FROM transacoes t WHERE t.negocio_id = n.id AND t.tipo = 'receita'), 0) AS total_receitas,
                  COALESCE((SELECT SUM(t.valor) FROM transacoes t WHERE t.negocio_id = n.id AND t.tipo = 'despesa'), 0) AS total_despesas
           FROM negocios n WHERE n.user_id = ?
           ORDER BY n.criado_em DESC LIMIT ? OFFSET ?""",
        (session["user_id"], per_page, offset),
    ).fetchall()
    conn.close()
    return jsonify(paginated_response([dict(r) for r in rows], total, page, per_page))

@app.route("/api/negocios", methods=["POST"])
@login_required
def criar_negocio():
    dados = dados_ou_form()
    _, erro_val = validar_dados(NegocioSchema, dados)
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    nome = (dados.get("nome") or "").strip()
    tipo = dados.get("tipo")
    if not nome or tipo not in ("digital", "fisico"):
        return jsonify({"erro": "Informe o nome e o tipo (digital ou físico)."}), 400

    status = dados.get("status")
    if status not in ("ativo", "inativo"):
        status = "ativo"

    logo = salvar_foto(request.files.get("logo"))

    conn = get_connection()
    cur = conn.execute(
        """INSERT INTO negocios
           (user_id, nome, tipo, segmento, descricao, plataforma, endereco, cidade,
            cnpj, email, telefone, data_inicio, status, investimento_inicial, logo, meta_mensal, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            nome,
            tipo,
            (dados.get("segmento") or "").strip(),
            (dados.get("descricao") or "").strip(),
            (dados.get("plataforma") or "").strip(),
            (dados.get("endereco") or "").strip(),
            (dados.get("cidade") or "").strip(),
            (dados.get("cnpj") or "").strip(),
            (dados.get("email") or "").strip(),
            (dados.get("telefone") or "").strip(),
            dados.get("data_inicio") or "",
            status,
            parse_float(dados.get("investimento_inicial")),
            logo,
            parse_float(dados.get("meta_mensal")),
            now(),
        ),
    )
    conn.commit()
    negocio = conn.execute(
        "SELECT * FROM negocios WHERE id = ?", (cur.lastrowid,)
    ).fetchone()
    conn.close()
    registrar_log("criou", "negócio", nome, "Tipo: " + ("Digital" if tipo == "digital" else "Físico"))
    return jsonify(dict(negocio)), 201

@app.route("/api/negocios/<int:negocio_id>", methods=["GET"])
@login_required
def detalhe_negocio(negocio_id):
    conn = get_connection()
    negocio = conn.execute(
        "SELECT * FROM negocios WHERE id = ? AND user_id = ?",
        (negocio_id, session["user_id"]),
    ).fetchone()
    if not negocio:
        conn.close()
        return jsonify({"erro": "Negócio não encontrado."}), 404

    stats = conn.execute(
        """SELECT
              COALESCE(SUM(CASE WHEN tipo = 'receita' THEN valor ELSE 0 END), 0) AS receitas,
              COALESCE(SUM(CASE WHEN tipo = 'despesa' THEN valor ELSE 0 END), 0) AS despesas,
              COUNT(*) AS qtd_transacoes
           FROM transacoes WHERE negocio_id = ? AND user_id = ?""",
        (negocio_id, session["user_id"]),
    ).fetchone()

    por_mes = conn.execute(
        """SELECT substr(data, 1, 7) AS mes,
                  COALESCE(SUM(CASE WHEN tipo = 'receita' THEN valor ELSE 0 END), 0) AS receitas,
                  COALESCE(SUM(CASE WHEN tipo = 'despesa' THEN valor ELSE 0 END), 0) AS despesas
           FROM transacoes WHERE negocio_id = ? AND user_id = ?
           GROUP BY substr(data, 1, 7) ORDER BY mes ASC""",
        (negocio_id, session["user_id"]),
    ).fetchall()
    anexos = conn.execute(
        "SELECT id, nome_arquivo, criado_em FROM anexos WHERE negocio_id = ? AND user_id = ? ORDER BY id DESC",
        (negocio_id, session["user_id"]),
    ).fetchall()
    investimentos = conn.execute(
        """SELECT *, COALESCE(valor_investido, 0) AS v_inv
           FROM investimentos WHERE negocio_id = ? AND user_id = ? ORDER BY data_aplicacao DESC, id DESC""",
        (negocio_id, session["user_id"]),
    ).fetchall()
    total_investido = conn.execute(
        "SELECT COALESCE(SUM(valor_investido), 0) AS t FROM investimentos WHERE negocio_id = ? AND user_id = ?",
        (negocio_id, session["user_id"]),
    ).fetchone()["t"]

    cripto_vinc = conn.execute(
        "SELECT * FROM cripto_ativos WHERE negocio_id = ? AND user_id = ? ORDER BY moeda ASC",
        (negocio_id, session["user_id"]),
    ).fetchall()
    rigs_vinc = conn.execute(
        "SELECT * FROM rigs WHERE negocio_id = ? AND user_id = ? ORDER BY nome ASC",
        (negocio_id, session["user_id"]),
    ).fetchall()
    canais_vinc = conn.execute(
        "SELECT * FROM canais WHERE negocio_id = ? AND user_id = ? ORDER BY nome ASC",
        (negocio_id, session["user_id"]),
    ).fetchall()
    conn.close()

    dados = dict(negocio)
    dados.update(dict(stats))
    dados["por_mes"] = [dict(r) for r in por_mes]
    dados["anexos"] = [dict(a) for a in anexos]
    dados["investimentos_vinculados"] = [dict(i) for i in investimentos]
    dados["total_investido_negocio"] = total_investido
    dados["cripto_vinculada"] = [dict(c) for c in cripto_vinc]
    dados["total_cripto_negocio"] = sum(
        float(c["quantidade"] or 0) * float(c["preco_atual"] or 0) for c in cripto_vinc
    )
    dados["rigs_vinculadas"] = [dict(r) for r in rigs_vinc]
    dados["canais_vinculados"] = [dict(c) for c in canais_vinc]
    dados["receita_canais_negocio"] = sum(float(c["receita_mensal"] or 0) for c in canais_vinc)
    return jsonify(dados)

@app.route("/api/negocios/<int:negocio_id>", methods=["PUT"])
@login_required
def editar_negocio(negocio_id):
    conn = get_connection()
    negocio = conn.execute(
        "SELECT * FROM negocios WHERE id = ? AND user_id = ?",
        (negocio_id, session["user_id"]),
    ).fetchone()
    if not negocio:
        conn.close()
        return jsonify({"erro": "Negócio não encontrado."}), 404
    conn.close()

    dados = dados_ou_form()
    nome = (dados.get("nome") or negocio["nome"]).strip() or negocio["nome"]
    tipo = dados.get("tipo") or negocio["tipo"]
    if tipo not in ("digital", "fisico"):
        tipo = negocio["tipo"]
    status = dados.get("status")
    if status not in ("ativo", "inativo"):
        status = negocio["status"]

    logo_novo = salvar_foto(request.files.get("logo"))
    logo = logo_novo if logo_novo else negocio["logo"]

    conn = get_connection()
    conn.execute(
        """UPDATE negocios SET nome=?, tipo=?, segmento=?, descricao=?, plataforma=?,
           endereco=?, cidade=?, cnpj=?, email=?, telefone=?, data_inicio=?, status=?,
           investimento_inicial=?, logo=?, meta_mensal=? WHERE id = ? AND user_id = ?""",
        (
            nome,
            tipo,
            (dados.get("segmento") or "").strip(),
            (dados.get("descricao") or "").strip(),
            (dados.get("plataforma") or "").strip(),
            (dados.get("endereco") or "").strip(),
            (dados.get("cidade") or "").strip(),
            (dados.get("cnpj") or "").strip(),
            (dados.get("email") or "").strip(),
            (dados.get("telefone") or "").strip(),
            dados.get("data_inicio") if dados.get("data_inicio") is not None else negocio["data_inicio"],
            status,
            parse_float(dados.get("investimento_inicial")) if dados.get("investimento_inicial") not in (None, "") else negocio["investimento_inicial"],
            logo,
            parse_float(dados.get("meta_mensal")) if dados.get("meta_mensal") not in (None, "") else negocio["meta_mensal"],
            negocio_id,
            session["user_id"],
        ),
    )
    conn.commit()
    atualizado = conn.execute(
        "SELECT * FROM negocios WHERE id = ?", (negocio_id,)
    ).fetchone()
    conn.close()
    registrar_log("editou", "negócio", nome, "")
    return jsonify(dict(atualizado))

@app.route("/api/negocios/<int:negocio_id>", methods=["DELETE"])
@login_required
def excluir_negocio(negocio_id):
    conn = get_connection()
    negocio = conn.execute(
        "SELECT * FROM negocios WHERE id = ? AND user_id = ?",
        (negocio_id, session["user_id"]),
    ).fetchone()
    if negocio and negocio["logo"]:
        caminho = os.path.join(FOTOS_DIR, negocio["logo"])
        if os.path.exists(caminho):
            os.remove(caminho)
    conn.execute(
        "DELETE FROM negocios WHERE id = ? AND user_id = ?",
        (negocio_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if negocio:
        registrar_log("excluiu", "negócio", negocio["nome"], "")
    return jsonify({"ok": True})

@app.route("/api/transacoes", methods=["GET"])
@login_required
def listar_transacoes():
    page, per_page, offset = get_pagination_params()
    negocio_id = request.args.get("negocio_id", type=int)
    tipo = request.args.get("tipo")
    mes = request.args.get("mes")

    filtro = " FROM transacoes WHERE user_id = ?"
    params = [session["user_id"]]

    if negocio_id:
        filtro += " AND negocio_id = ?"
        params.append(negocio_id)
    if tipo in ("receita", "despesa"):
        filtro += " AND tipo = ?"
        params.append(tipo)
    if mes:
        filtro += " AND substr(data, 1, 7) = ?"
        params.append(mes)

    conn = get_connection()
    total = conn.execute("SELECT COUNT(*) AS c" + filtro, params).fetchone()["c"]
    rows = conn.execute(
        "SELECT *" + filtro + " ORDER BY data DESC, id DESC LIMIT ? OFFSET ?",
        params + [per_page, offset],
    ).fetchall()
    conn.close()
    return jsonify(paginated_response([dict(r) for r in rows], total, page, per_page))

@app.route("/api/transacoes", methods=["POST"])
@login_required
def criar_transacao():
    dados = request.get_json() or {}
    dados.setdefault("categoria", "Geral")
    _, erro_val = validar_dados(TransacaoSchema, dados)
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    tipo = dados.get("tipo")
    if tipo not in ("receita", "despesa"):
        return jsonify({"erro": "Tipo inválido (use receita ou despesa)."}), 400
    valor = parse_float(dados.get("valor"))
    if valor <= 0:
        return jsonify({"erro": "O valor deve ser maior que zero."}), 400

    negocio_id = dados.get("negocio_id")
    contato_id = dados.get("contato_id")

    conn = get_connection()
    if negocio_id:
        neg = conn.execute(
            "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
            (negocio_id, session["user_id"]),
        ).fetchone()
        if not neg:
            conn.close()
            return jsonify({"erro": "Negócio não encontrado."}), 404
        negocio_id = neg["id"]

    if contato_id:
        c = conn.execute(
            "SELECT id FROM contatos WHERE id = ? AND user_id = ?",
            (contato_id, session["user_id"]),
        ).fetchone()
        if not c:
            conn.close()
            return jsonify({"erro": "Contato não encontrado."}), 404
    else:
        contato_id = None

    cur = conn.execute(
        """INSERT INTO transacoes (user_id, negocio_id, tipo, categoria, descricao, valor, data, criado_em, contato_id, recorrente)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            negocio_id,
            tipo,
            (dados.get("categoria") or "Geral").strip(),
            (dados.get("descricao") or "").strip(),
            valor,
            dados.get("data") or now().split(" ")[0],
            now(),
            contato_id,
            1 if dados.get("recorrente") else 0,
        ),
    )
    primeiro_id = cur.lastrowid

    if dados.get("recorrente"):
        data_base = dados.get("data") or now().split(" ")[0]
        try:
            ano, mes, dia = int(data_base[0:4]), int(data_base[5:7]), int(data_base[8:10])
        except (ValueError, IndexError):
            ano, mes, dia = datetime.now().year, datetime.now().month, datetime.now().day
        for i in range(1, 12):
            m = mes + i
            a = ano + (m - 1) // 12
            m = (m - 1) % 12 + 1
            ultimo_dia = [31, 29 if a % 4 == 0 and (a % 100 != 0 or a % 400 == 0) else 28,
                          31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
            data_parcela = "%04d-%02d-%02d" % (a, m, min(dia, ultimo_dia))
            conn.execute(
                """INSERT INTO transacoes (user_id, negocio_id, tipo, categoria, descricao, valor, data, criado_em, contato_id, recorrente)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    session["user_id"],
                    negocio_id,
                    tipo,
                    (dados.get("categoria") or "Geral").strip(),
                    (dados.get("descricao") or "").strip() + " (recorrente)",
                    valor,
                    data_parcela,
                    now(),
                    contato_id,
                    1,
                ),
            )

    conn.commit()
    transacao = conn.execute(
        "SELECT * FROM transacoes WHERE id = ?", (primeiro_id,)
    ).fetchone()
    conn.close()
    registrar_log(
        "registrou",
        "transação",
        (transacao["descricao"] or transacao["categoria"]),
        ("Receita" if tipo == "receita" else "Despesa")
        + " de R$ "
        + f"{valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
        + (" · recorrente mensal (12x)" if dados.get("recorrente") else ""),
    )
    return jsonify(dict(transacao)), 201

@app.route("/api/transacoes/<int:transacao_id>", methods=["DELETE"])
@login_required
def excluir_transacao(transacao_id):
    conn = get_connection()
    t = conn.execute(
        "SELECT * FROM transacoes WHERE id = ? AND user_id = ?",
        (transacao_id, session["user_id"]),
    ).fetchone()
    conn.execute(
        "DELETE FROM transacoes WHERE id = ? AND user_id = ?",
        (transacao_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if t:
        registrar_log(
            "excluiu", "transação",
            (t["descricao"] or t["categoria"]),
            ("Receita" if t["tipo"] == "receita" else "Despesa") + " de R$ " + f"{t['valor']:,.2f}".replace(",", "X").replace(".", ",").replace("X", "."),
        )
    return jsonify({"ok": True})

@app.route("/api/financeiro/resumo")
@login_required
def resumo_financeiro():
    mes = request.args.get("mes")
    conn = get_connection()

    def soma_por_tipo(tipo, filtro_mes):
        sql = "SELECT COALESCE(SUM(valor), 0) AS total FROM transacoes WHERE user_id = ? AND tipo = ?"
        params = [session["user_id"], tipo]
        if filtro_mes:
            sql += " AND substr(data, 1, 7) = ?"
            params.append(filtro_mes)
        return conn.execute(sql, params).fetchone()["total"]

    receitas = soma_por_tipo("receita", mes)
    despesas = soma_por_tipo("despesa", mes)
    saldo = receitas - despesas

    por_categoria = conn.execute(
        """SELECT tipo, categoria, SUM(valor) AS total, COUNT(*) AS qtd
           FROM transacoes WHERE user_id = ?
           GROUP BY tipo, categoria ORDER BY total DESC""",
        (session["user_id"],),
    ).fetchall()

    por_negocio = conn.execute(
        """SELECT n.id, n.nome, n.tipo,
                  COALESCE(SUM(CASE WHEN t.tipo = 'receita' THEN t.valor ELSE 0 END), 0) AS receitas,
                  COALESCE(SUM(CASE WHEN t.tipo = 'despesa' THEN t.valor ELSE 0 END), 0) AS despesas
           FROM negocios n
           LEFT JOIN transacoes t ON t.negocio_id = n.id AND t.user_id = ?
           WHERE n.user_id = ?
           GROUP BY n.id ORDER BY (receitas - despesas) DESC""",
        (session["user_id"], session["user_id"]),
    ).fetchall()

    meses = conn.execute(
        "SELECT DISTINCT substr(data, 1, 7) AS mes FROM transacoes WHERE user_id = ? ORDER BY mes DESC",
        (session["user_id"],),
    ).fetchall()

    por_mes = conn.execute(
        """SELECT substr(data, 1, 7) AS mes,
                  COALESCE(SUM(CASE WHEN tipo = 'receita' THEN valor ELSE 0 END), 0) AS receitas,
                  COALESCE(SUM(CASE WHEN tipo = 'despesa' THEN valor ELSE 0 END), 0) AS despesas
           FROM transacoes WHERE user_id = ? GROUP BY substr(data, 1, 7)
           ORDER BY mes ASC""",
        (session["user_id"],),
    ).fetchall()

    folha_mensal = conn.execute(
        "SELECT COALESCE(SUM(salario), 0) AS total FROM funcionarios WHERE user_id = ?",
        (session["user_id"],),
    ).fetchone()["total"]

    qtd_funcionarios = conn.execute(
        "SELECT COUNT(*) AS qtd FROM funcionarios WHERE user_id = ?",
        (session["user_id"],),
    ).fetchone()["qtd"]

    conn.close()
    return jsonify({
        "receitas": receitas,
        "despesas": despesas,
        "saldo": saldo,
        "lucratividade": (receitas - despesas) / receitas if receitas else 0,
        "por_categoria": [dict(r) for r in por_categoria],
        "por_negocio": [dict(r) for r in por_negocio],
        "por_mes": [dict(r) for r in por_mes],
        "folha_mensal": folha_mensal,
        "qtd_funcionarios": qtd_funcionarios,
        "meses": [r["mes"] for r in meses],
    })

ALLOWED_EXT = {"png", "jpg", "jpeg", "gif", "webp"}

@app.route("/fotos/<path:nome>")
def servir_foto(nome):
    return send_from_directory(FOTOS_DIR, nome)

@app.route("/api/funcionarios", methods=["GET"])
@login_required
def listar_funcionarios():
    hoje = datetime.now().strftime("%Y-%m-%d")
    conn = get_connection()
    rows = conn.execute(
        """SELECT f.*, p.hora_entrada AS ponto_entrada, p.hora_saida AS ponto_saida,
                  COALESCE((SELECT COUNT(*) FROM pontos pp WHERE pp.funcionario_id = f.id), 0) AS qtd_pontos
           FROM funcionarios f
           LEFT JOIN pontos p ON p.funcionario_id = f.id AND p.data = ?
           WHERE f.user_id = ? ORDER BY f.criado_em DESC""",
        (hoje, session["user_id"]),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/funcionarios", methods=["POST"])
@login_required
def criar_funcionario():
    _, erro_val = validar_dados(FuncionarioSchema, dados_ou_form())
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    nome = (request.form.get("nome") or "").strip()
    if not nome:
        return jsonify({"erro": "Informe o nome do funcionário."}), 400

    foto = salvar_foto(request.files.get("foto"))
    salario = parse_float(request.form.get("salario"))

    conn = get_connection()
    cur = conn.execute(
        """INSERT INTO funcionarios
           (user_id, nome, foto, data_nascimento, funcao, data_admissao, salario, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            nome,
            foto,
            request.form.get("data_nascimento") or "",
            (request.form.get("funcao") or "").strip(),
            request.form.get("data_admissao") or "",
            salario,
            now(),
        ),
    )
    conn.commit()
    func = conn.execute(
        "SELECT * FROM funcionarios WHERE id = ?", (cur.lastrowid,)
    ).fetchone()
    conn.close()
    registrar_log("cadastrou", "funcionário", nome, request.form.get("funcao") or "")
    return jsonify(dict(func)), 201

@app.route("/api/funcionarios/<int:func_id>", methods=["DELETE"])
@login_required
def excluir_funcionario(func_id):
    conn = get_connection()
    func = conn.execute(
        "SELECT * FROM funcionarios WHERE id = ? AND user_id = ?",
        (func_id, session["user_id"]),
    ).fetchone()
    if not func:
        conn.close()
        return jsonify({"erro": "Funcionário não encontrado."}), 404
    if func["foto"]:
        caminho = os.path.join(FOTOS_DIR, func["foto"])
        if os.path.exists(caminho):
            os.remove(caminho)
    conn.execute(
        "DELETE FROM funcionarios WHERE id = ? AND user_id = ?",
        (func_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    registrar_log("excluiu", "funcionário", func["nome"], "")
    return jsonify({"ok": True})

@app.route("/api/funcionarios/<int:func_id>/ponto", methods=["POST"])
@login_required
def bater_ponto(func_id):
    conn = get_connection()
    func = conn.execute(
        "SELECT id, nome FROM funcionarios WHERE id = ? AND user_id = ?",
        (func_id, session["user_id"]),
    ).fetchone()
    if not func:
        conn.close()
        return jsonify({"erro": "Funcionário não encontrado."}), 404

    data = datetime.now().strftime("%Y-%m-%d")
    hora = datetime.now().strftime("%H:%M:%S")

    registro = conn.execute(
        "SELECT * FROM pontos WHERE funcionario_id = ? AND data = ?",
        (func_id, data),
    ).fetchone()

    if not registro:
        conn.execute(
            "INSERT INTO pontos (funcionario_id, user_id, data, hora_entrada, hora_saida, criado_em) VALUES (?, ?, ?, ?, NULL, ?)",
            (func_id, session["user_id"], data, hora, now()),
        )
        conn.commit()
        conn.close()
        registrar_log("registrou", "ponto", func["nome"], "Entrada às " + hora[:5])
        return jsonify({"ok": True, "tipo": "entrada", "hora": hora})
    elif not registro["hora_saida"]:
        conn.execute(
            "UPDATE pontos SET hora_saida = ? WHERE id = ?",
            (hora, registro["id"]),
        )
        conn.commit()
        conn.close()
        registrar_log("registrou", "ponto", func["nome"], "Saída às " + hora[:5])
        return jsonify({"ok": True, "tipo": "saida", "hora": hora})
    else:
        conn.close()
        return jsonify({"erro": "Ponto já completo hoje (entrada e saída registradas)."}), 400

@app.route("/api/funcionarios/<int:func_id>/pontos", methods=["GET"])
@login_required
def listar_pontos(func_id):
    conn = get_connection()
    func = conn.execute(
        "SELECT id FROM funcionarios WHERE id = ? AND user_id = ?",
        (func_id, session["user_id"]),
    ).fetchone()
    if not func:
        conn.close()
        return jsonify({"erro": "Funcionário não encontrado."}), 404
    rows = conn.execute(
        "SELECT * FROM pontos WHERE funcionario_id = ? ORDER BY data DESC, id DESC",
        (func_id,),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/veiculos", methods=["GET"])
@login_required
def listar_veiculos():
    page, per_page, offset = get_pagination_params()
    conn = get_connection()
    total = conn.execute(
        "SELECT COUNT(*) AS c FROM veiculos WHERE user_id = ?",
        (session["user_id"],),
    ).fetchone()["c"]
    rows = conn.execute(
        "SELECT * FROM veiculos WHERE user_id = ? ORDER BY criado_em DESC LIMIT ? OFFSET ?",
        (session["user_id"], per_page, offset),
    ).fetchall()
    conn.close()
    return jsonify(paginated_response([dict(r) for r in rows], total, page, per_page))

@app.route("/api/veiculos", methods=["POST"])
@login_required
def criar_veiculo():
    _, erro_val = validar_dados(VeiculoSchema, dados_ou_form())
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    modelo = (request.form.get("modelo") or "").strip()
    propriedade = request.form.get("propriedade")
    if not modelo or propriedade not in ("proprio", "alugado"):
        return jsonify({"erro": "Informe o modelo e se o veículo é próprio ou alugado."}), 400

    foto = salvar_foto(request.files.get("foto"))
    try:
        ano = int(request.form.get("ano") or 0) or None
    except (TypeError, ValueError):
        ano = None
    custo = parse_float(request.form.get("custo"))

    conn = get_connection()
    cur = conn.execute(
        """INSERT INTO veiculos
           (user_id, modelo, tipo_veiculo, placa, ano, cor, propriedade, custo, observacoes, foto, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            modelo,
            (request.form.get("tipo_veiculo") or "").strip(),
            (request.form.get("placa") or "").strip().upper(),
            ano,
            (request.form.get("cor") or "").strip(),
            propriedade,
            custo,
            (request.form.get("observacoes") or "").strip(),
            foto,
            now(),
        ),
    )
    conn.commit()
    veiculo = conn.execute(
        "SELECT * FROM veiculos WHERE id = ?", (cur.lastrowid,)
    ).fetchone()
    conn.close()
    registrar_log("cadastrou", "veículo", modelo, "Propriedade: " + ("Próprio" if propriedade == "proprio" else "Alugado"))
    return jsonify(dict(veiculo)), 201

@app.route("/api/veiculos/<int:veiculo_id>", methods=["DELETE"])
@login_required
def excluir_veiculo(veiculo_id):
    conn = get_connection()
    veiculo = conn.execute(
        "SELECT * FROM veiculos WHERE id = ? AND user_id = ?",
        (veiculo_id, session["user_id"]),
    ).fetchone()
    conn.execute(
        "DELETE FROM veiculos WHERE id = ? AND user_id = ?",
        (veiculo_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if veiculo:
        registrar_log("excluiu", "veículo", veiculo["modelo"], "")
    return jsonify({"ok": True})

@app.route("/api/reunioes", methods=["GET"])
@login_required
def listar_reunioes():
    page, per_page, offset = get_pagination_params()
    conn = get_connection()
    total = conn.execute(
        "SELECT COUNT(*) AS c FROM reunioes WHERE user_id = ?",
        (session["user_id"],),
    ).fetchone()["c"]
    rows = conn.execute(
        "SELECT * FROM reunioes WHERE user_id = ? ORDER BY data, hora LIMIT ? OFFSET ?",
        (session["user_id"], per_page, offset),
    ).fetchall()
    conn.close()
    return jsonify(paginated_response([dict(r) for r in rows], total, page, per_page))

@app.route("/api/reunioes", methods=["POST"])
@login_required
def criar_reuniao():
    dados = request.get_json() or {}
    _, erro_val = validar_dados(ReuniaoSchema, dados)
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    titulo = (dados.get("titulo") or "").strip()
    data = (dados.get("data") or "").strip()
    if not titulo or not data:
        return jsonify({"erro": "Informe o título e a data da reunião."}), 400

    conn = get_connection()
    cur = conn.execute(
        """INSERT INTO reunioes
           (user_id, titulo, data, hora, com_quem, local, lembrete, observacoes, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            titulo,
            data,
            (dados.get("hora") or "").strip(),
            (dados.get("com_quem") or "").strip(),
            (dados.get("local") or "").strip(),
            (dados.get("lembrete") or "").strip(),
            (dados.get("observacoes") or "").strip(),
            now(),
        ),
    )
    conn.commit()
    reuniao = conn.execute(
        "SELECT * FROM reunioes WHERE id = ?", (cur.lastrowid,)
    ).fetchone()
    conn.close()
    registrar_log("agendou", "reunião", titulo, "Data: " + data)
    return jsonify(dict(reuniao)), 201

@app.route("/api/reunioes/<int:reuniao_id>", methods=["DELETE"])
@login_required
def excluir_reuniao(reuniao_id):
    conn = get_connection()
    r = conn.execute(
        "SELECT * FROM reunioes WHERE id = ? AND user_id = ?",
        (reuniao_id, session["user_id"]),
    ).fetchone()
    conn.execute(
        "DELETE FROM reunioes WHERE id = ? AND user_id = ?",
        (reuniao_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if r:
        registrar_log("excluiu", "reunião", r["titulo"], "")
    return jsonify({"ok": True})

@app.route("/api/investimentos", methods=["GET"])
@login_required
def listar_investimentos():
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM investimentos WHERE user_id = ? ORDER BY criado_em DESC",
        (session["user_id"],),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/investimentos", methods=["POST"])
@login_required
def criar_investimento():
    dados = request.get_json() or {}
    _, erro_val = validar_dados(InvestimentoSchema, dados)
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    nome = (dados.get("nome") or "").strip()
    if not nome:
        return jsonify({"erro": "Informe o nome do investimento."}), 400

    status = dados.get("status")
    if status not in ("ativo", "encerrado"):
        status = "ativo"

    negocio_id = dados.get("negocio_id")
    conn = get_connection()
    if negocio_id:
        neg = conn.execute(
            "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
            (negocio_id, session["user_id"]),
        ).fetchone()
        negocio_id = neg["id"] if neg else None

    cur = conn.execute(
        """INSERT INTO investimentos
           (user_id, nome, tipo, plataforma, valor_investido, valor_atual,
            data_aplicacao, status, observacoes, negocio_id, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            nome,
            (dados.get("tipo") or "").strip(),
            (dados.get("plataforma") or "").strip(),
            parse_float(dados.get("valor_investido")),
            parse_float(dados.get("valor_atual")),
            dados.get("data_aplicacao") or "",
            status,
            (dados.get("observacoes") or "").strip(),
            negocio_id,
            now(),
        ),
    )
    conn.commit()
    inv = conn.execute(
        "SELECT * FROM investimentos WHERE id = ?", (cur.lastrowid,)
    ).fetchone()
    conn.close()
    registrar_log("investiu", "investimento", nome, "Aplicado: R$ " + f"{parse_float(dados.get('valor_investido')):,.2f}".replace(",", "X").replace(".", ",").replace("X", "."))
    return jsonify(dict(inv)), 201

@app.route("/api/investimentos/<int:investimento_id>", methods=["PUT"])
@login_required
def editar_investimento(investimento_id):
    conn = get_connection()
    inv = conn.execute(
        "SELECT * FROM investimentos WHERE id = ? AND user_id = ?",
        (investimento_id, session["user_id"]),
    ).fetchone()
    if not inv:
        conn.close()
        return jsonify({"erro": "Investimento não encontrado."}), 404
    conn.close()

    dados = request.get_json(silent=True) or {}
    nome = (dados.get("nome") or inv["nome"]).strip() or inv["nome"]
    status = dados.get("status")
    if status not in ("ativo", "encerrado"):
        status = inv["status"]

    conn = get_connection()
    negocio_id = inv["negocio_id"] if "negocio_id" in inv.keys() else None
    if "negocio_id" in dados:
        if dados.get("negocio_id"):
            neg = conn.execute(
                "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
                (dados.get("negocio_id"), session["user_id"]),
            ).fetchone()
            negocio_id = neg["id"] if neg else None
        else:
            negocio_id = None
    conn.execute(
        """UPDATE investimentos SET nome=?, tipo=?, plataforma=?, valor_investido=?,
           valor_atual=?, data_aplicacao=?, status=?, observacoes=?, negocio_id=? WHERE id = ? AND user_id = ?""",
        (
            nome,
            (dados.get("tipo") or "").strip(),
            (dados.get("plataforma") or "").strip(),
            parse_float(dados.get("valor_investido")) if dados.get("valor_investido") not in (None, "") else inv["valor_investido"],
            parse_float(dados.get("valor_atual")) if dados.get("valor_atual") not in (None, "") else inv["valor_atual"],
            dados.get("data_aplicacao") if dados.get("data_aplicacao") is not None else inv["data_aplicacao"],
            status,
            (dados.get("observacoes") or "").strip(),
            negocio_id,
            investimento_id,
            session["user_id"],
        ),
    )
    conn.commit()
    atualizado = conn.execute(
        "SELECT * FROM investimentos WHERE id = ?", (investimento_id,)
    ).fetchone()
    conn.close()
    registrar_log("editou", "investimento", nome, "")
    return jsonify(dict(atualizado))

@app.route("/api/investimentos/<int:investimento_id>", methods=["DELETE"])
@login_required
def excluir_investimento(investimento_id):
    conn = get_connection()
    inv = conn.execute(
        "SELECT * FROM investimentos WHERE id = ? AND user_id = ?",
        (investimento_id, session["user_id"]),
    ).fetchone()
    conn.execute(
        "DELETE FROM investimentos WHERE id = ? AND user_id = ?",
        (investimento_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if inv:
        registrar_log("excluiu", "investimento", inv["nome"], "")
    return jsonify({"ok": True})

@app.route("/api/contatos", methods=["GET"])
@login_required
def listar_contatos():
    page, per_page, offset = get_pagination_params()
    conn = get_connection()
    total = conn.execute(
        "SELECT COUNT(*) AS c FROM contatos WHERE user_id = ?",
        (session["user_id"],),
    ).fetchone()["c"]
    rows = conn.execute(
        "SELECT * FROM contatos WHERE user_id = ? ORDER BY nome ASC LIMIT ? OFFSET ?",
        (session["user_id"], per_page, offset),
    ).fetchall()
    conn.close()
    return jsonify(paginated_response([dict(r) for r in rows], total, page, per_page))

@app.route("/api/contatos", methods=["POST"])
@login_required
def criar_contato():
    dados = dados_ou_form()
    _, erro_val = validar_dados(ContatoSchema, dados)
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    nome = (dados.get("nome") or "").strip()
    if not nome:
        return jsonify({"erro": "Informe o nome do contato."}), 400

    foto = salvar_foto(request.files.get("foto"))

    conn = get_connection()
    cur = conn.execute(
        """INSERT INTO contatos
           (user_id, nome, relacao, empresa, telefone, email, rede_social,
            cidade, observacoes, foto, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            nome,
            (dados.get("relacao") or "").strip(),
            (dados.get("empresa") or "").strip(),
            (dados.get("telefone") or "").strip(),
            (dados.get("email") or "").strip(),
            (dados.get("rede_social") or "").strip(),
            (dados.get("cidade") or "").strip(),
            (dados.get("observacoes") or "").strip(),
            foto,
            now(),
        ),
    )
    conn.commit()
    contato = conn.execute(
        "SELECT * FROM contatos WHERE id = ?", (cur.lastrowid,)
    ).fetchone()
    conn.close()
    registrar_log("adicionou", "contato", nome, (dados.get("relacao") or "").strip())
    return jsonify(dict(contato)), 201

@app.route("/api/contatos/<int:contato_id>", methods=["PUT"])
@login_required
def editar_contato(contato_id):
    conn = get_connection()
    contato = conn.execute(
        "SELECT * FROM contatos WHERE id = ? AND user_id = ?",
        (contato_id, session["user_id"]),
    ).fetchone()
    if not contato:
        conn.close()
        return jsonify({"erro": "Contato não encontrado."}), 404
    conn.close()

    dados = dados_ou_form()
    nome = (dados.get("nome") or contato["nome"]).strip() or contato["nome"]

    foto_nova = salvar_foto(request.files.get("foto"))
    foto = foto_nova if foto_nova else contato["foto"]

    conn = get_connection()
    conn.execute(
        """UPDATE contatos SET nome=?, relacao=?, empresa=?, telefone=?, email=?,
           rede_social=?, cidade=?, observacoes=?, foto=? WHERE id = ? AND user_id = ?""",
        (
            nome,
            (dados.get("relacao") or "").strip() if "relacao" in dados else contato["relacao"],
            (dados.get("empresa") or "").strip(),
            (dados.get("telefone") or "").strip(),
            (dados.get("email") or "").strip(),
            (dados.get("rede_social") or "").strip(),
            (dados.get("cidade") or "").strip(),
            (dados.get("observacoes") or "").strip(),
            foto,
            contato_id,
            session["user_id"],
        ),
    )
    conn.commit()
    atualizado = conn.execute(
        "SELECT * FROM contatos WHERE id = ?", (contato_id,)
    ).fetchone()
    conn.close()
    registrar_log("editou", "contato", nome, "")
    return jsonify(dict(atualizado))

@app.route("/api/contatos/<int:contato_id>", methods=["DELETE"])
@login_required
def excluir_contato(contato_id):
    conn = get_connection()
    contato = conn.execute(
        "SELECT * FROM contatos WHERE id = ? AND user_id = ?",
        (contato_id, session["user_id"]),
    ).fetchone()
    if contato and contato["foto"]:
        caminho = os.path.join(FOTOS_DIR, contato["foto"])
        if os.path.exists(caminho):
            os.remove(caminho)
    conn.execute(
        "UPDATE transacoes SET contato_id = NULL WHERE contato_id = ? AND user_id = ?",
        (contato_id, session["user_id"]),
    )
    conn.execute(
        "DELETE FROM contatos WHERE id = ? AND user_id = ?",
        (contato_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if contato:
        registrar_log("removeu", "contato", contato["nome"], "")
    return jsonify({"ok": True})

TIPOS_ENTIDADE = {"negocio", "contato", "investimento", "funcionario", "veiculo"}

@app.route("/api/vinculos", methods=["GET"])
@login_required
def listar_vinculos():
    mes = request.args.get("mes") or datetime.now().strftime("%Y-%m")
    conn = get_connection()
    rows = conn.execute(
        """SELECT v.*,
           COALESCE((SELECT SUM(t.valor) FROM transacoes t
                     WHERE t.user_id = v.user_id AND t.tipo = 'receita'
                       AND t.contato_id = (CASE
                         WHEN v.entidade_a_tipo = 'contato' THEN v.entidade_a_id
                         WHEN v.entidade_b_tipo = 'contato' THEN v.entidade_b_id
                         ELSE -1 END)
                       AND substr(t.data, 1, 7) = ?), 0) AS realizado_mes
           FROM vinculos v WHERE v.user_id = ? ORDER BY v.criado_em DESC""",
        (mes, session["user_id"]),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/vinculos", methods=["POST"])
@login_required
def criar_vinculo():
    dados = request.get_json() or {}

    a_tipo = (dados.get("entidade_a_tipo") or "").strip()
    b_tipo = (dados.get("entidade_b_tipo") or "").strip()
    try:
        a_id = int(dados.get("entidade_a_id"))
        b_id = int(dados.get("entidade_b_id"))
    except (TypeError, ValueError):
        return jsonify({"erro": "Selecione as duas entidades para vincular."}), 400

    if a_tipo not in TIPOS_ENTIDADE or b_tipo not in TIPOS_ENTIDADE:
        return jsonify({"erro": "Tipo de entidade inválido."}), 400
    if a_tipo == b_tipo and a_id == b_id:
        return jsonify({"erro": "Escolha entidades diferentes para vincular."}), 400

    tabelas = {
        "negocio": "negocios",
        "contato": "contatos",
        "investimento": "investimentos",
        "funcionario": "funcionarios",
        "veiculo": "veiculos",
    }

    conn = get_connection()
    for tipo, eid in ((a_tipo, a_id), (b_tipo, b_id)):
        existe = conn.execute(
            f"SELECT id FROM {tabelas[tipo]} WHERE id = ? AND user_id = ?",
            (eid, session["user_id"]),
        ).fetchone()
        if not existe:
            conn.close()
            return jsonify({"erro": "Entidade não encontrada: " + tipo + "."}), 404

    cur = conn.execute(
        """INSERT INTO vinculos
           (user_id, entidade_a_tipo, entidade_a_id, entidade_b_tipo, entidade_b_id,
            relacao, valor, observacoes, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            a_tipo,
            a_id,
            b_tipo,
            b_id,
            (dados.get("relacao") or "").strip(),
            parse_float(dados.get("valor")),
            (dados.get("observacoes") or "").strip(),
            now(),
        ),
    )
    conn.commit()
    vinculo = conn.execute(
        "SELECT * FROM vinculos WHERE id = ?", (cur.lastrowid,)
    ).fetchone()
    conn.close()
    registrar_log("vinculou", "vínculo", dados.get("relacao") or "entidades", "Entre " + a_tipo + " #" + str(a_id) + " e " + b_tipo + " #" + str(b_id))
    return jsonify(dict(vinculo)), 201

@app.route("/api/vinculos/<int:vinculo_id>", methods=["DELETE"])
@login_required
def excluir_vinculo(vinculo_id):
    conn = get_connection()
    v = conn.execute(
        "SELECT * FROM vinculos WHERE id = ? AND user_id = ?",
        (vinculo_id, session["user_id"]),
    ).fetchone()
    conn.execute(
        "DELETE FROM vinculos WHERE id = ? AND user_id = ?",
        (vinculo_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if v:
        registrar_log("removeu", "vínculo", v["relacao"] or "", "")
    return jsonify({"ok": True})

ETAPAS_ESTRATEGIA = ("planejamento", "teste", "validada", "escalando")

@app.route("/api/nichos", methods=["GET"])
@login_required
def listar_nichos():
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM nichos WHERE user_id = ? ORDER BY nome ASC",
        (session["user_id"],),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/nichos", methods=["POST"])
@login_required
def criar_nicho():
    dados = request.get_json() or {}
    nome = (dados.get("nome") or "").strip()
    if not nome:
        return jsonify({"erro": "Informe o nome do nicho."}), 400
    conn = get_connection()
    cur = conn.execute(
        "INSERT INTO nichos (user_id, nome, cor, criado_em) VALUES (?, ?, ?, ?)",
        (session["user_id"], nome, (dados.get("cor") or "").strip(), now()),
    )
    conn.commit()
    nicho = conn.execute("SELECT * FROM nichos WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    registrar_log("criou", "nicho", nome, "")
    return jsonify(dict(nicho)), 201

@app.route("/api/nichos/<int:nicho_id>", methods=["DELETE"])
@login_required
def excluir_nicho(nicho_id):
    conn = get_connection()
    n = conn.execute(
        "SELECT * FROM nichos WHERE id = ? AND user_id = ?",
        (nicho_id, session["user_id"]),
    ).fetchone()
    conn.execute(
        "DELETE FROM nichos WHERE id = ? AND user_id = ?",
        (nicho_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if n:
        registrar_log("excluiu", "nicho", n["nome"], "")
    return jsonify({"ok": True})

@app.route("/api/estrategias", methods=["GET"])
@login_required
def listar_estrategias():
    nicho_id = request.args.get("nicho_id", type=int)
    sql = "SELECT * FROM estrategias WHERE user_id = ?"
    params = [session["user_id"]]
    if nicho_id:
        sql += " AND nicho_id = ?"
        params.append(nicho_id)
    sql += " ORDER BY criado_em DESC"
    conn = get_connection()
    rows = conn.execute(sql, params).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/estrategias", methods=["POST"])
@login_required
def criar_estrategia():
    dados = request.get_json() or {}
    titulo = (dados.get("titulo") or "").strip()
    if not titulo:
        return jsonify({"erro": "Informe o título da estratégia."}), 400
    etapa = dados.get("etapa") or "planejamento"
    if etapa not in ETAPAS_ESTRATEGIA:
        etapa = "planejamento"
    nicho_id = dados.get("nicho_id")
    conn = get_connection()
    if nicho_id:
        n = conn.execute(
            "SELECT id FROM nichos WHERE id = ? AND user_id = ?",
            (nicho_id, session["user_id"]),
        ).fetchone()
        nicho_id = n["id"] if n else None
    cur = conn.execute(
        """INSERT INTO estrategias
           (user_id, nicho_id, titulo, tipo, etapa, conteudo, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            nicho_id,
            titulo,
            (dados.get("tipo") or "").strip(),
            etapa,
            (dados.get("conteudo") or "").strip(),
            now(),
        ),
    )
    conn.commit()
    est = conn.execute("SELECT * FROM estrategias WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    registrar_log("criou", "estratégia", titulo, "")
    return jsonify(dict(est)), 201

@app.route("/api/estrategias/<int:estrategia_id>", methods=["PUT"])
@login_required
def editar_estrategia(estrategia_id):
    conn = get_connection()
    est = conn.execute(
        "SELECT * FROM estrategias WHERE id = ? AND user_id = ?",
        (estrategia_id, session["user_id"]),
    ).fetchone()
    if not est:
        conn.close()
        return jsonify({"erro": "Estratégia não encontrada."}), 404
    conn.close()

    dados = request.get_json(silent=True) or {}
    titulo = (dados.get("titulo") or est["titulo"]).strip() or est["titulo"]
    etapa = dados.get("etapa")
    if etapa not in ETAPAS_ESTRATEGIA:
        etapa = est["etapa"]

    conn = get_connection()
    nicho_id = est["nicho_id"]
    if "nicho_id" in dados:
        if dados.get("nicho_id"):
            n = conn.execute(
                "SELECT id FROM nichos WHERE id = ? AND user_id = ?",
                (dados.get("nicho_id"), session["user_id"]),
            ).fetchone()
            nicho_id = n["id"] if n else None
        else:
            nicho_id = None
    conn.execute(
        "UPDATE estrategias SET nicho_id=?, titulo=?, tipo=?, etapa=?, conteudo=? WHERE id = ? AND user_id = ?",
        (
            nicho_id,
            titulo,
            (dados.get("tipo") or "").strip() if "tipo" in dados else est["tipo"],
            etapa,
            (dados.get("conteudo") or "").strip() if "conteudo" in dados else est["conteudo"],
            estrategia_id,
            session["user_id"],
        ),
    )
    conn.commit()
    atualizado = conn.execute("SELECT * FROM estrategias WHERE id = ?", (estrategia_id,)).fetchone()
    conn.close()
    registrar_log("editou", "estratégia", titulo, "")
    return jsonify(dict(atualizado))

@app.route("/api/estrategias/<int:estrategia_id>", methods=["DELETE"])
@login_required
def excluir_estrategia(estrategia_id):
    conn = get_connection()
    est = conn.execute(
        "SELECT * FROM estrategias WHERE id = ? AND user_id = ?",
        (estrategia_id, session["user_id"]),
    ).fetchone()
    conn.execute(
        "DELETE FROM estrategias WHERE id = ? AND user_id = ?",
        (estrategia_id, session["user_id"]),
    )
    conn.commit()
    conn.close()
    if est:
        registrar_log("excluiu", "estratégia", est["titulo"], "")
    return jsonify({"ok": True})


CAMPOS_NUMERICOS = {
    "investimento_inicial", "meta_mensal", "valor", "salario", "custo",
    "valor_investido", "valor_atual", "ano", "negocio_id", "contato_id",
    "recorrente", "quantidade", "preco_medio", "hashrate",
}


def validar_dados(schema, dados):
    """Valida o payload com Pydantic, ignorando numericos enviados como vazio.

    Formularios multipart mandam "" para campos numericos opcionais; o schema
    espera float/int e rejeitaria. Aqui esses campos vazios sao descartados
    antes da validacao (os defaults do schema entram no lugar).
    """
    limpo = {}
    for chave, valor in dados.items():
        if isinstance(valor, str) and valor.strip() == "" and chave in CAMPOS_NUMERICOS:
            continue
        limpo[chave] = valor
    return validar(schema, limpo)


def obter_config(user_id, chave, padrao=""):
    conn = get_connection()
    row = conn.execute(
        "SELECT valor FROM configuracoes WHERE user_id = ? AND chave = ?",
        (user_id, chave),
    ).fetchone()
    conn.close()
    return row["valor"] if row else padrao


def salvar_config(user_id, chave, valor):
    conn = get_connection()
    conn.execute(
        """INSERT INTO configuracoes (user_id, chave, valor, atualizado_em)
           VALUES (?, ?, ?, ?)
           ON CONFLICT (user_id, chave) DO UPDATE SET valor = excluded.valor,
           atualizado_em = excluded.atualizado_em""",
        (user_id, chave, valor, now()),
    )
    conn.commit()
    conn.close()


@app.route("/api/ia/config", methods=["GET"])
@login_required
def ia_config_get():
    provedor = obter_config(session["user_id"], "ia_provedor", "desativada")
    chave = obter_config(session["user_id"], "ia_api_key", "")
    modelo = obter_config(session["user_id"], "ia_modelo", "")
    mascarada = ("…" + chave[-4:]) if len(chave) > 4 else ""
    return jsonify({"provedor": provedor, "chave_mascarada": mascarada, "tem_chave": bool(chave), "modelo": modelo})


@app.route("/api/ia/config", methods=["POST"])
@login_required
def ia_config_post():
    dados = request.get_json() or {}
    provedor = (dados.get("provedor") or "").strip().lower()
    if provedor not in ("desativada", "grok", "gemini"):
        return jsonify({"erro": "Provedor inválido (use grok ou gemini)."}), 400
    salvar_config(session["user_id"], "ia_provedor", provedor)
    if "api_key" in dados and dados.get("api_key"):
        salvar_config(session["user_id"], "ia_api_key", dados.get("api_key").strip())
    if "modelo" in dados:
        salvar_config(session["user_id"], "ia_modelo", (dados.get("modelo") or "").strip())
    registrar_log("configurou", "ia", provedor, "")
    return jsonify({"ok": True})


def chamar_ia_organizar(provedor, api_key, modelo, prompt):
    import urllib.request
    if provedor == "grok":
        modelo_final = modelo or "grok-3-mini"
        corpo = json.dumps({
            "model": modelo_final,
            "messages": [
                {"role": "system", "content": "Você responde SOMENTE com JSON válido, sem markdown, sem explicações."},
                {"role": "user", "content": prompt},
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.2,
        }).encode("utf-8")
        req = urllib.request.Request(
            "https://api.x.ai/v1/chat/completions",
            data=corpo,
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + api_key},
            method="POST",
        )
    else:
        modelo_final = modelo or "gemini-2.0-flash"
        corpo = json.dumps({
            "system_instruction": {"parts": [{"text": "Você responde SOMENTE com JSON válido, sem markdown, sem explicações."}]},
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
        }).encode("utf-8")
        req = urllib.request.Request(
            "https://generativelanguage.googleapis.com/v1beta/models/" + modelo_final + ":generateContent?key=" + api_key,
            data=corpo,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
    with urllib.request.urlopen(req, timeout=90) as resp:
        bruto = json.loads(resp.read().decode("utf-8"))
    if provedor == "grok":
        return bruto["choices"][0]["message"]["content"]
    return bruto["candidates"][0]["content"]["parts"][0]["text"]


def extrair_lista_organizacao(texto):
    t = (texto or "").strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else t
        if t.rstrip().endswith("```"):
            t = t.rstrip()[:-3]
    try:
        dados = json.loads(t)
    except Exception:
        return []
    if isinstance(dados, list):
        return dados
    if isinstance(dados, dict):
        for chave in ("organizacao", "estrategias", "items", "itens", "mudancas"):
            if isinstance(dados.get(chave), list):
                return dados[chave]
    return []


@app.route("/api/ia/organizar", methods=["POST"])
@login_required
def ia_organizar():
    uid = session["user_id"]
    provedor = obter_config(uid, "ia_provedor", "desativada")
    api_key = obter_config(uid, "ia_api_key", "")
    modelo = obter_config(uid, "ia_modelo", "")
    if provedor not in ("grok", "gemini") or not api_key:
        return jsonify({"erro": "Configure um provedor de IA e a chave de API nas Configurações."}), 400

    conn = get_connection()
    nichos = [dict(r) for r in conn.execute(
        "SELECT id, nome FROM nichos WHERE user_id = ? ORDER BY nome", (uid,)).fetchall()]
    estrategias = [dict(r) for r in conn.execute(
        "SELECT id, nicho_id, titulo, tipo, etapa, conteudo FROM estrategias WHERE user_id = ?", (uid,)).fetchall()]
    conn.close()

    if not estrategias:
        return jsonify({"erro": "Não há estratégias para organizar."}), 400

    prompt = (
        "Você é um organizador de estratégias de negócio. Analise a lista abaixo e devolva SOMENTE um JSON "
        "com as mudanças necessárias de etapa (e nicho, se estiver claramente errado).\n"
        "Etapas válidas: planejamento, teste, validada, escalando.\n"
        "Formato exato: {\"organizacao\": [{\"id\": 1, \"etapa\": \"teste\", \"motivo\": \"curto\"}]}\n"
        "Inclua apenas itens que realmente precisam mudar de etapa. Seja conservador.\n\n"
        "NICHOS: " + json.dumps([{"id": n["id"], "nome": n["nome"]} for n in nichos], ensure_ascii=False) + "\n"
        "ESTRATEGIAS: " + json.dumps(estrategias, ensure_ascii=False)
    )

    try:
        resposta = chamar_ia_organizar(provedor, api_key, modelo, prompt)
    except Exception as e:
        return jsonify({"erro": "Falha ao chamar a IA: " + str(e)[:160]}), 502

    mudancas = extrair_lista_organizacao(resposta)
    aplicadas = []
    ignoradas = 0
    conn = get_connection()
    for m in mudancas:
        try:
            eid = int(m.get("id"))
        except (TypeError, ValueError):
            ignoradas += 1
            continue
        etapa = (m.get("etapa") or "").strip().lower()
        if etapa not in ETAPAS_ESTRATEGIA:
            ignoradas += 1
            continue
        existe = conn.execute(
            "SELECT id, titulo, etapa FROM estrategias WHERE id = ? AND user_id = ?",
            (eid, uid),
        ).fetchone()
        if not existe:
            ignoradas += 1
            continue
        nicho_id = None
        if m.get("nicho_id") is not None:
            try:
                nid = int(m.get("nicho_id"))
            except (TypeError, ValueError):
                nid = None
            if nid:
                ok = conn.execute(
                    "SELECT id FROM nichos WHERE id = ? AND user_id = ?", (nid, uid)
                ).fetchone()
                nicho_id = ok["id"] if ok else None
        if etapa == existe["etapa"] and (nicho_id is None or nicho_id == existe["nicho_id"] if "nicho_id" in existe.keys() else True):
            continue
        if nicho_id is not None:
            conn.execute("UPDATE estrategias SET etapa = ?, nicho_id = ? WHERE id = ?",
                         (etapa, nicho_id, eid))
        else:
            conn.execute("UPDATE estrategias SET etapa = ? WHERE id = ?", (etapa, eid))
        aplicadas.append({"titulo": existe["titulo"], "etapa": etapa,
                          "motivo": (m.get("motivo") or "")[:140]})
    conn.commit()
    conn.close()

    registrar_log("organizou", "ia", provedor, f"{len(aplicadas)} mudança(s) aplicada(s)")
    return jsonify({"ok": True, "aplicadas": aplicadas, "ignoradas": ignoradas,
                    "mensagem": f"IA aplicou {len(aplicadas)} mudança(s)." if aplicadas
                    else "A IA analisou e não sugeriu mudanças."})

@app.route("/api/cripto", methods=["GET"])
@login_required
def listar_cripto():
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM cripto_ativos WHERE user_id = ? ORDER BY criado_em DESC",
        (session["user_id"],),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/cripto", methods=["POST"])
@login_required
def criar_cripto():
    dados = request.get_json() or {}
    moeda = (dados.get("moeda") or "").strip().upper()
    if not moeda:
        return jsonify({"erro": "Informe a moeda (ex.: BTC)."}), 400
    conn = get_connection()
    negocio_id = dados.get("negocio_id")
    if negocio_id:
        neg = conn.execute(
            "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
            (negocio_id, session["user_id"]),
        ).fetchone()
        negocio_id = neg["id"] if neg else None
    cur = conn.execute(
        """INSERT INTO cripto_ativos
           (user_id, moeda, quantidade, preco_medio, preco_atual, corretora, observacoes, negocio_id, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            moeda,
            parse_float(dados.get("quantidade")),
            parse_float(dados.get("preco_medio")),
            parse_float(dados.get("preco_atual")),
            (dados.get("corretora") or "").strip(),
            (dados.get("observacoes") or "").strip(),
            negocio_id,
            now(),
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM cripto_ativos WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    registrar_log("adicionou", "cripto", moeda, "")
    return jsonify(dict(row)), 201


@app.route("/api/cripto/<int:cid>", methods=["PUT"])
@login_required
def editar_cripto(cid):
    conn = get_connection()
    atual = conn.execute(
        "SELECT * FROM cripto_ativos WHERE id = ? AND user_id = ?",
        (cid, session["user_id"]),
    ).fetchone()
    if not atual:
        conn.close()
        return jsonify({"erro": "Ativo não encontrado."}), 404
    conn.close()
    dados = request.get_json(silent=True) or {}
    moeda = (dados.get("moeda") or atual["moeda"]).strip().upper() or atual["moeda"]
    conn = get_connection()
    negocio_id = atual["negocio_id"] if "negocio_id" in atual.keys() else None
    if "negocio_id" in dados:
        if dados.get("negocio_id"):
            neg = conn.execute(
                "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
                (dados.get("negocio_id"), session["user_id"]),
            ).fetchone()
            negocio_id = neg["id"] if neg else None
        else:
            negocio_id = None
    conn.execute(
        """UPDATE cripto_ativos SET moeda=?, quantidade=?, preco_medio=?, preco_atual=?,
           corretora=?, observacoes=?, negocio_id=? WHERE id = ? AND user_id = ?""",
        (
            moeda,
            parse_float(dados.get("quantidade")) if dados.get("quantidade") not in (None, "") else atual["quantidade"],
            parse_float(dados.get("preco_medio")) if dados.get("preco_medio") not in (None, "") else atual["preco_medio"],
            parse_float(dados.get("preco_atual")) if dados.get("preco_atual") not in (None, "") else atual["preco_atual"],
            (dados.get("corretora") or "").strip() if "corretora" in dados else atual["corretora"],
            (dados.get("observacoes") or "").strip() if "observacoes" in dados else atual["observacoes"],
            negocio_id,
            cid,
            session["user_id"],
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM cripto_ativos WHERE id = ?", (cid,)).fetchone()
    conn.close()
    registrar_log("editou", "cripto", moeda, "")
    return jsonify(dict(row))


@app.route("/api/cripto/<int:cid>", methods=["DELETE"])
@login_required
def excluir_cripto(cid):
    conn = get_connection()
    row = conn.execute(
        "SELECT * FROM cripto_ativos WHERE id = ? AND user_id = ?",
        (cid, session["user_id"]),
    ).fetchone()
    conn.execute("DELETE FROM cripto_ativos WHERE id = ? AND user_id = ?", (cid, session["user_id"]))
    conn.commit()
    conn.close()
    if row:
        registrar_log("removeu", "cripto", row["moeda"], "")
    return jsonify({"ok": True})


@app.route("/api/rigs", methods=["GET"])
@login_required
def listar_rigs():
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM rigs WHERE user_id = ? ORDER BY criado_em DESC",
        (session["user_id"],),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/rigs", methods=["POST"])
@login_required
def criar_rig():
    dados = request.get_json() or {}
    nome = (dados.get("nome") or "").strip()
    if not nome:
        return jsonify({"erro": "Informe o nome."}), 400
    conn = get_connection()
    negocio_id = dados.get("negocio_id")
    if negocio_id:
        neg = conn.execute(
            "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
            (negocio_id, session["user_id"]),
        ).fetchone()
        negocio_id = neg["id"] if neg else None
    cur = conn.execute(
        """INSERT INTO rigs
           (user_id, nome, moeda, hashrate, hashrate_unidade, potencia_w, tarifa_kwh,
            producao_dia, preco_moeda, observacoes, negocio_id, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            nome,
            (dados.get("moeda") or "").strip().upper(),
            parse_float(dados.get("hashrate")),
            (dados.get("hashrate_unidade") or "").strip(),
            parse_float(dados.get("potencia_w")),
            parse_float(dados.get("tarifa_kwh")),
            parse_float(dados.get("producao_dia")),
            parse_float(dados.get("preco_moeda")),
            (dados.get("observacoes") or "").strip(),
            negocio_id,
            now(),
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM rigs WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    registrar_log("adicionou", "mineração", nome, "")
    return jsonify(dict(row)), 201


@app.route("/api/rigs/<int:rid>", methods=["PUT"])
@login_required
def editar_rig(rid):
    conn = get_connection()
    atual = conn.execute(
        "SELECT * FROM rigs WHERE id = ? AND user_id = ?", (rid, session["user_id"])
    ).fetchone()
    if not atual:
        conn.close()
        return jsonify({"erro": "Rig não encontrada."}), 404
    conn.close()
    dados = request.get_json(silent=True) or {}

    def num(campo):
        v = dados.get(campo)
        return parse_float(v) if v not in (None, "") else atual[campo]

    nome = (dados.get("nome") or atual["nome"]).strip() or atual["nome"]
    conn = get_connection()
    negocio_id = atual["negocio_id"] if "negocio_id" in atual.keys() else None
    if "negocio_id" in dados:
        if dados.get("negocio_id"):
            neg = conn.execute(
                "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
                (dados.get("negocio_id"), session["user_id"]),
            ).fetchone()
            negocio_id = neg["id"] if neg else None
        else:
            negocio_id = None
    conn.execute(
        """UPDATE rigs SET nome=?, moeda=?, hashrate=?, hashrate_unidade=?, potencia_w=?,
           tarifa_kwh=?, producao_dia=?, preco_moeda=?, observacoes=?, negocio_id=? WHERE id = ? AND user_id = ?""",
        (
            nome,
            (dados.get("moeda") or "").strip().upper() if "moeda" in dados else atual["moeda"],
            num("hashrate"),
            (dados.get("hashrate_unidade") or "").strip() if "hashrate_unidade" in dados else atual["hashrate_unidade"],
            num("potencia_w"),
            num("tarifa_kwh"),
            num("producao_dia"),
            num("preco_moeda"),
            (dados.get("observacoes") or "").strip() if "observacoes" in dados else atual["observacoes"],
            negocio_id,
            rid,
            session["user_id"],
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM rigs WHERE id = ?", (rid,)).fetchone()
    conn.close()
    registrar_log("editou", "mineração", nome, "")
    return jsonify(dict(row))


@app.route("/api/rigs/<int:rid>", methods=["DELETE"])
@login_required
def excluir_rig(rid):
    conn = get_connection()
    row = conn.execute(
        "SELECT * FROM rigs WHERE id = ? AND user_id = ?", (rid, session["user_id"])
    ).fetchone()
    conn.execute("DELETE FROM rigs WHERE id = ? AND user_id = ?", (rid, session["user_id"]))
    conn.commit()
    conn.close()
    if row:
        registrar_log("removeu", "mineração", row["nome"], "")
    return jsonify({"ok": True})


@app.route("/api/canais", methods=["GET"])
@login_required
def listar_canais():
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM canais WHERE user_id = ? ORDER BY criado_em DESC",
        (session["user_id"],),
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/canais", methods=["POST"])
@login_required
def criar_canal():
    dados = request.get_json() or {}
    nome = (dados.get("nome") or "").strip()
    if not nome:
        return jsonify({"erro": "Informe o nome."}), 400
    try:
        inscritos = int(dados.get("inscritos") or 0)
    except (TypeError, ValueError):
        inscritos = 0
    conn = get_connection()
    negocio_id = dados.get("negocio_id")
    if negocio_id:
        neg = conn.execute(
            "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
            (negocio_id, session["user_id"]),
        ).fetchone()
        negocio_id = neg["id"] if neg else None
    cur = conn.execute(
        """INSERT INTO canais
           (user_id, nome, plataforma, formato, inscritos, rpm, receita_mensal, link, observacoes, negocio_id, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            session["user_id"],
            nome,
            (dados.get("plataforma") or "").strip(),
            (dados.get("formato") or "").strip(),
            inscritos,
            parse_float(dados.get("rpm")),
            parse_float(dados.get("receita_mensal")),
            (dados.get("link") or "").strip(),
            (dados.get("observacoes") or "").strip(),
            negocio_id,
            now(),
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM canais WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    registrar_log("adicionou", "canal", nome, "")
    return jsonify(dict(row)), 201


@app.route("/api/canais/<int:canal_id>", methods=["PUT"])
@login_required
def editar_canal(canal_id):
    conn = get_connection()
    atual = conn.execute(
        "SELECT * FROM canais WHERE id = ? AND user_id = ?", (canal_id, session["user_id"])
    ).fetchone()
    if not atual:
        conn.close()
        return jsonify({"erro": "Canal não encontrado."}), 404
    conn.close()
    dados = request.get_json(silent=True) or {}
    nome = (dados.get("nome") or atual["nome"]).strip() or atual["nome"]
    try:
        inscritos = int(dados.get("inscritos")) if dados.get("inscritos") not in (None, "") else atual["inscritos"]
    except (TypeError, ValueError):
        inscritos = atual["inscritos"]
    conn = get_connection()
    negocio_id = atual["negocio_id"] if "negocio_id" in atual.keys() else None
    if "negocio_id" in dados:
        if dados.get("negocio_id"):
            neg = conn.execute(
                "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
                (dados.get("negocio_id"), session["user_id"]),
            ).fetchone()
            negocio_id = neg["id"] if neg else None
        else:
            negocio_id = None
    conn.execute(
        """UPDATE canais SET nome=?, plataforma=?, formato=?, inscritos=?, rpm=?,
           receita_mensal=?, link=?, observacoes=?, negocio_id=? WHERE id = ? AND user_id = ?""",
        (
            nome,
            (dados.get("plataforma") or "").strip() if "plataforma" in dados else atual["plataforma"],
            (dados.get("formato") or "").strip() if "formato" in dados else atual["formato"],
            inscritos,
            parse_float(dados.get("rpm")) if dados.get("rpm") not in (None, "") else atual["rpm"],
            parse_float(dados.get("receita_mensal")) if dados.get("receita_mensal") not in (None, "") else atual["receita_mensal"],
            (dados.get("link") or "").strip() if "link" in dados else atual["link"],
            (dados.get("observacoes") or "").strip() if "observacoes" in dados else atual["observacoes"],
            negocio_id,
            canal_id,
            session["user_id"],
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM canais WHERE id = ?", (canal_id,)).fetchone()
    conn.close()
    registrar_log("editou", "canal", nome, "")
    return jsonify(dict(row))


@app.route("/api/canais/<int:canal_id>", methods=["DELETE"])
@login_required
def excluir_canal(canal_id):
    conn = get_connection()
    row = conn.execute(
        "SELECT * FROM canais WHERE id = ? AND user_id = ?", (canal_id, session["user_id"])
    ).fetchone()
    conn.execute("DELETE FROM canais WHERE id = ? AND user_id = ?", (canal_id, session["user_id"]))
    conn.commit()
    conn.close()
    if row:
        registrar_log("removeu", "canal", row["nome"], "")
    return jsonify({"ok": True})


@app.route("/api/logs", methods=["GET"])
@login_required
def listar_logs():
    limite = request.args.get("limite", 300, type=int)
    entidade = request.args.get("entidade")
    busca = (request.args.get("busca") or "").strip()

    sql = """SELECT l.* FROM logs l WHERE l.user_id = ?"""
    params = [session["user_id"]]

    if entidade:
        sql += " AND l.entidade = ?"
        params.append(entidade)
    if busca:
        sql += " AND (l.nome LIKE ? OR l.detalhes LIKE ? OR l.acao LIKE ?)"
        like = "%" + busca + "%"
        params.extend([like, like, like])

    sql += " ORDER BY l.id DESC LIMIT ?"
    params.append(min(limite, 1000))

    conn = get_connection()
    rows = conn.execute(sql, params).fetchall()
    total = conn.execute(
        "SELECT COUNT(*) AS qtd FROM logs WHERE user_id = ?", (session["user_id"],)
    ).fetchone()["qtd"]
    conn.close()
    return jsonify({"total": total, "registros": [dict(r) for r in rows]})

TABELAS_BACKUP = [
    "negocios", "contatos", "investimentos", "funcionarios",
    "veiculos", "reunioes", "transacoes", "pontos", "vinculos",
]

@app.route("/api/backup")
@login_required
def baixar_backup():
    conn = get_connection()
    dados = {}
    for tabela in TABELAS_BACKUP:
        rows = conn.execute(
            "SELECT * FROM {} WHERE user_id = ?".format(tabela),
            (session["user_id"],),
        ).fetchall()
        dados[tabela] = [dict(r) for r in rows]
    conn.close()

    payload = {
        "app": "Gestão Orus",
        "versao": 1,
        "exportado_em": now(),
        "dados": dados,
    }
    nome = "backup-orus-" + datetime.now().strftime("%Y%m%d-%H%M%S") + ".json"
    return Response(
        json.dumps(payload, ensure_ascii=False, indent=2),
        mimetype="application/json",
        headers={"Content-Disposition": "attachment; filename=" + nome},
    )

@app.route("/api/exportar/transacoes")
@login_required
def exportar_transacoes_csv():
    conn = get_connection()
    rows = conn.execute(
        """SELECT t.data, t.tipo, t.categoria,
                  COALESCE(n.nome, 'Geral') AS negocio_nome,
                  COALESCE(c.nome, '') AS contato_nome,
                  t.descricao, t.valor
           FROM transacoes t
           LEFT JOIN negocios n ON n.id = t.negocio_id
           LEFT JOIN contatos c ON c.id = t.contato_id
           WHERE t.user_id = ?
           ORDER BY t.data DESC, t.id DESC""",
        (session["user_id"],),
    ).fetchall()
    conn.close()

    saida = io.StringIO()
    writer = csv.writer(saida, delimiter=";")
    writer.writerow(["Data", "Tipo", "Categoria", "Negócio", "Cliente/Contato", "Descrição", "Valor"])
    for r in rows:
        writer.writerow([
            formatar_data_br(r["data"]),
            "Receita" if r["tipo"] == "receita" else "Despesa",
            r["categoria"],
            r["negocio_nome"],
            r["contato_nome"],
            r["descricao"],
            f"{r['valor']:.2f}".replace(".", ","),
        ])

    return Response(
        "\ufeff" + saida.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=transacoes-orus.csv"},
    )

def formatar_data_br(data):
    if not data or len(data) < 10:
        return data or ""
    p = data.split("-")
    return "{}/{}/{}".format(p[2], p[1], p[0])

@app.route("/api/restaurar", methods=["POST"])
@login_required
def restaurar_backup():
    arquivo = request.files.get("arquivo")
    if not arquivo or not arquivo.filename:
        return jsonify({"erro": "Selecione um arquivo de backup."}), 400

    try:
        conteudo = json.loads(arquivo.read().decode("utf-8"))
        dados = conteudo["dados"]
        if not isinstance(dados, dict):
            raise ValueError()
    except Exception:
        return jsonify({"erro": "Arquivo de backup inválido."}), 400

    conn = get_connection()
    cur = conn.cursor()

    colunas = {}
    for tabela in TABELAS_BACKUP:
        colunas[tabela] = [r[1] for r in cur.execute("PRAGMA table_info({})".format(tabela)).fetchall()]
        cur.execute("DELETE FROM {} WHERE user_id = ?".format(tabela), (session["user_id"],))

    def inserir(tabela, linhas):
        mapa = {}
        cols_validas = [c for c in colunas[tabela] if c != "id"]
        for linha in linhas:
            valores = {c: linha[c] for c in cols_validas if c in linha}
            valores["user_id"] = session["user_id"]
            cs = ",".join(valores.keys())
            qs = ",".join("?" for _ in valores)
            cur.execute(
                "INSERT INTO {} ({}) VALUES ({})".format(tabela, cs, qs),
                list(valores.values()),
            )
            mapa[linha.get("id")] = cur.lastrowid
        return mapa

    mapas = {}
    for tabela in ["negocios", "contatos", "investimentos", "funcionarios", "veiculos", "reunioes"]:
        mapas[tabela] = inserir(tabela, dados.get(tabela, []))

    tipo_para_tabela = {
        "negocio": "negocios",
        "contato": "contatos",
        "investimento": "investimentos",
        "funcionario": "funcionarios",
        "veiculo": "veiculos",
    }

    total = 0
    for t in dados.get("transacoes", []):
        valores = {c: t[c] for c in colunas["transacoes"] if c != "id" and c in t and c != "user_id"}
        valores["user_id"] = session["user_id"]
        negocio_velho = valores.pop("negocio_id", None)
        contato_velho = valores.pop("contato_id", None)
        valores["negocio_id"] = mapas["negocios"].get(negocio_velho) if negocio_velho else None
        valores["contato_id"] = mapas["contatos"].get(contato_velho) if contato_velho else None
        cs = ",".join(valores.keys())
        qs = ",".join("?" for _ in valores)
        cur.execute(
            "INSERT INTO transacoes ({}) VALUES ({})".format(cs, qs),
            list(valores.values()),
        )
        total += 1

    for p in dados.get("pontos", []):
        valores = {c: p[c] for c in colunas["pontos"] if c != "id" and c in p and c != "user_id"}
        func_velho = valores.pop("funcionario_id", None)
        valores["funcionario_id"] = mapas["funcionarios"].get(func_velho)
        valores["user_id"] = session["user_id"]
        cs = ",".join(valores.keys())
        qs = ",".join("?" for _ in valores)
        cur.execute(
            "INSERT INTO pontos ({}) VALUES ({})".format(cs, qs),
            list(valores.values()),
        )

    for v in dados.get("vinculos", []):
        mapa_a = mapas.get(tipo_para_tabela.get(v.get("entidade_a_tipo"), ""), {})
        mapa_b = mapas.get(tipo_para_tabela.get(v.get("entidade_b_tipo"), ""), {})
        novo_a = mapa_a.get(v.get("entidade_a_id"))
        novo_b = mapa_b.get(v.get("entidade_b_id"))
        if not novo_a or not novo_b:
            continue
        cur.execute(
            """INSERT INTO vinculos (user_id, entidade_a_tipo, entidade_a_id, entidade_b_tipo,
               entidade_b_id, relacao, valor, observacoes, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                session["user_id"],
                v.get("entidade_a_tipo"), novo_a,
                v.get("entidade_b_tipo"), novo_b,
                v.get("relacao") or "", parse_float(v.get("valor")),
                v.get("observacoes") or "", now(),
            ),
        )
        total += 1

    conn.commit()
    conn.close()

    registrar_log("restaurou", "backup", "", "{} registros restaurados".format(total))
    return jsonify({"ok": True, "mensagem": "Backup restaurado com sucesso!"})

@app.route("/anexos/<path:nome>")
def servir_anexo(nome):
    return send_from_directory(ANEXOS_DIR, nome, as_attachment=False)

@app.route("/api/negocios/<int:negocio_id>/anexos", methods=["POST"])
@login_required
def enviar_anexo(negocio_id):
    conn = get_connection()
    negocio = conn.execute(
        "SELECT id FROM negocios WHERE id = ? AND user_id = ?",
        (negocio_id, session["user_id"]),
    ).fetchone()
    if not negocio:
        conn.close()
        return jsonify({"erro": "Negócio não encontrado."}), 404
    conn.close()

    arquivo = request.files.get("arquivo")
    ext = (arquivo.filename.rsplit(".", 1)[-1].lower() if arquivo and "." in arquivo.filename else "")
    if not arquivo or not arquivo.filename:
        return jsonify({"erro": "Selecione um arquivo."}), 400
    if ext not in ALLOWED_ANEXO:
        return jsonify({"erro": "Formato não permitido (use PDF ou imagem)."}), 400

    os.makedirs(ANEXOS_DIR, exist_ok=True)
    nome_seguro = secure_filename(arquivo.filename)
    caminho_final = datetime.now().strftime("%Y%m%d%H%M%S%f") + "_" + nome_seguro
    arquivo.save(os.path.join(ANEXOS_DIR, caminho_final))

    conn = get_connection()
    cur = conn.execute(
        "INSERT INTO anexos (user_id, negocio_id, nome_arquivo, caminho, criado_em) VALUES (?, ?, ?, ?, ?)",
        (session["user_id"], negocio_id, arquivo.filename, caminho_final, now()),
    )
    conn.commit()
    anexo = conn.execute("SELECT id, nome_arquivo, criado_em FROM anexos WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    registrar_log("anexou", "negócio", arquivo.filename, "")
    return jsonify(dict(anexo)), 201

@app.route("/api/anexos/<int:anexo_id>", methods=["DELETE"])
@login_required
def excluir_anexo(anexo_id):
    conn = get_connection()
    anexo = conn.execute(
        "SELECT * FROM anexos WHERE id = ? AND user_id = ?",
        (anexo_id, session["user_id"]),
    ).fetchone()
    if not anexo:
        conn.close()
        return jsonify({"erro": "Anexo não encontrado."}), 404
    conn.execute("DELETE FROM anexos WHERE id = ?", (anexo_id,))
    conn.commit()
    conn.close()
    caminho = os.path.join(ANEXOS_DIR, anexo["caminho"])
    if os.path.exists(caminho):
        os.remove(caminho)
    return jsonify({"ok": True})

def somar_um_mes(data_str):
    ano, mes, dia = int(data_str[:4]), int(data_str[5:7]), int(data_str[8:10])
    mes += 1
    if mes > 12:
        mes = 1
        ano += 1
    ultimo = [31, 29 if ano % 4 == 0 and (ano % 100 != 0 or ano % 400 == 0) else 28,
              31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1]
    return "%04d-%02d-%02d" % (ano, mes, min(dia, ultimo))

def processar_recorrentes(user_id):
    """Gera automaticamente as parcelas recorrentes vencidas até hoje."""
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM transacoes WHERE user_id = ? AND recorrente = 1",
        (user_id,),
    ).fetchall()

    grupos = {}
    for r in rows:
        desc = (r["descricao"] or "").replace(" (recorrente)", "")
        chave = (r["tipo"], r["categoria"], round(float(r["valor"]), 2), desc,
                 r["negocio_id"], r["contato_id"])
        atual = grupos.get(chave)
        if not atual or r["data"] > atual["data"]:
            grupos[chave] = r

    hoje_s = datetime.now().strftime("%Y-%m-%d")
    geradas = 0
    for chave, ultima in grupos.items():
        data_atual = ultima["data"]
        for _ in range(36):
            proxima = somar_um_mes(data_atual)
            if proxima > hoje_s:
                break
            dup = conn.execute(
                """SELECT id FROM transacoes WHERE user_id = ? AND data = ? AND tipo = ?
                   AND categoria = ? AND ABS(valor - ?) < 0.005 LIMIT 1""",
                (user_id, proxima, chave[0], chave[1], chave[2]),
            ).fetchone()
            if not dup:
                conn.execute(
                    """INSERT INTO transacoes
                       (user_id, negocio_id, tipo, categoria, descricao, valor, data, criado_em, contato_id, recorrente)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)""",
                    (user_id, chave[4], chave[0], chave[1],
                     chave[3] + " (recorrente)", chave[2], proxima, now(), chave[5]),
                )
                geradas += 1
            data_atual = proxima

    conn.commit()
    conn.close()
    return geradas

def salvar_metrica_diaria(user_id):
    """Tira uma foto diária das métricas — alimenta a base histórica da IA."""
    conn = get_connection()
    mes = datetime.now().strftime("%Y-%m")
    hoje_s = datetime.now().strftime("%Y-%m-%d")
    agg = conn.execute(
        """SELECT COALESCE(SUM(CASE WHEN tipo='receita' THEN valor END), 0) AS rec,
                  COALESCE(SUM(CASE WHEN tipo='despesa' THEN valor END), 0) AS desp
           FROM transacoes WHERE user_id = ? AND substr(data, 1, 7) = ?""",
        (user_id, mes),
    ).fetchone()
    contagens = {}
    for t in ("negocios", "contatos", "vinculos"):
        contagens[t] = conn.execute(
            "SELECT COUNT(*) AS q FROM {} WHERE user_id = ?".format(t), (user_id,)
        ).fetchone()["q"]
    contratos = conn.execute(
        "SELECT COALESCE(SUM(valor), 0) AS v FROM vinculos WHERE user_id = ?",
        (user_id,),
    ).fetchone()["v"]

    conn.execute("DELETE FROM metricas WHERE user_id = ? AND data = ?", (user_id, hoje_s))
    conn.execute(
        """INSERT INTO metricas (user_id, data, receitas_mes, despesas_mes, negocios,
                                 contatos, vinculos, contratos_valor, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (user_id, hoje_s, agg["rec"], agg["desp"], contagens["negocios"],
         contagens["contatos"], contagens["vinculos"], contratos, now()),
    )
    conn.commit()
    conn.close()

@app.route("/api/motor/executar", methods=["POST"])
@login_required
def motor_executar():
    uid = session["user_id"]
    geradas = processar_recorrentes(uid)
    salvar_metrica_diaria(uid)
    return jsonify({"ok": True, "recorrentes_geradas": geradas})

def sem_acento(texto):
    return "".join(
        c for c in unicodedata.normalize("NFD", texto)
        if unicodedata.category(c) != "Mn"
    )

@app.route("/api/ia/insights")
@login_required
def ia_insights():
    uid = session["user_id"]
    conn = get_connection()
    hoje_dt = datetime.now()
    mes = hoje_dt.strftime("%Y-%m")
    dia = hoje_dt.day
    dias_no_mes = calendar.monthrange(hoje_dt.year, hoje_dt.month)[1]

    insights = []

    metas = conn.execute(
        "SELECT nome, meta_mensal FROM negocios WHERE user_id = ? AND meta_mensal > 0",
        (uid,),
    ).fetchall()
    for m in metas:
        rec = conn.execute(
            """SELECT COALESCE(SUM(valor), 0) AS v FROM transacoes
               WHERE user_id = ? AND tipo = 'receita' AND negocio_id IN
               (SELECT id FROM negocios WHERE user_id = ? AND nome = ?)
               AND substr(data, 1, 7) = ?""",
            (uid, uid, m["nome"], mes),
        ).fetchone()["v"]
        meta = float(m["meta_mensal"])
        if rec >= meta:
            insights.append({"nivel": "ok", "icone": "&#127942;", "titulo": "Meta batida: " + m["nome"],
                             "texto": f"Faturou {fmt_br(rec)} — meta era {fmt_br(meta)}. Hora de subir a meta?"})
        else:
            projecao = (rec / dia) * dias_no_mes if dia > 0 else 0
            pct = (rec / meta) * 100 if meta else 0
            if projecao < meta * 0.85:
                insights.append({"nivel": "critico", "icone": "&#9888;",
                                 "titulo": "Meta em risco: " + m["nome"],
                                 "texto": f"Vai {fmt_br(rec)} ({pct:.0f}% da meta) e a projeção do mês fecha em {fmt_br(projecao)}. Faltam {dias_no_mes - dia} dias."})
            elif dia > 15 and pct < 50:
                insights.append({"nivel": "atencao", "icone": "&#9203;",
                                 "titulo": "Meta lenta: " + m["nome"],
                                 "texto": f"Só {pct:.0f}% da meta com o mês adiantado. Precisa de {fmt_br(meta - rec)} nos próximos {dias_no_mes - dia} dias."})

    atrasados = []
    vinculos = conn.execute(
        "SELECT * FROM vinculos WHERE user_id = ? AND valor > 0", (uid,)
    ).fetchall()
    for v in vinculos:
        if v["relacao"] not in ("Presta serviço para", "É cliente de", "Recebe dinheiro de"):
            continue
        cid = v["entidade_a_id"] if v["entidade_a_tipo"] == "contato" else (
            v["entidade_b_id"] if v["entidade_b_tipo"] == "contato" else None)
        if not cid:
            continue
        realizado = conn.execute(
            """SELECT COALESCE(SUM(valor), 0) AS s FROM transacoes
               WHERE user_id = ? AND contato_id = ? AND tipo = 'receita' AND substr(data, 1, 7) = ?""",
            (uid, cid, mes),
        ).fetchone()["s"]
        if realizado <= 0 and dia >= 8:
            nome = conn.execute("SELECT nome FROM contatos WHERE id = ?", (cid,)).fetchone()
            if nome:
                atrasados.append(nome["nome"])
    if atrasados:
        insights.append({"nivel": "critico", "icone": "&#128176;",
                         "titulo": f"{len(atrasados)} cliente(s) sem pagar este mês",
                         "texto": "Sem receita registrada até dia " + str(dia) + ": " + ", ".join(atrasados[:4]) + ". Vale cobrar!"})

    mes_ant = somar_um_mes(mes + "-01")[:7]
    cat_atual = conn.execute(
        """SELECT categoria, SUM(valor) AS t FROM transacoes
           WHERE user_id = ? AND tipo = 'despesa' AND substr(data, 1, 7) = ?
           GROUP BY categoria""", (uid, mes)).fetchall()
    for c in cat_atual:
        anterior = conn.execute(
            """SELECT COALESCE(SUM(valor), 0) AS t FROM transacoes
               WHERE user_id = ? AND tipo='despesa' AND categoria=? AND substr(data,1,7)=?""",
            (uid, c["categoria"], mes_ant)).fetchone()["t"]
        if anterior > 0 and c["t"] > anterior * 1.4 and dia >= 10:
            insights.append({"nivel": "atencao", "icone": "&#128200;",
                             "titulo": "Gasto subindo: " + c["categoria"],
                             "texto": f"Já vai {fmt_br(c['t'])} neste mês vs {fmt_br(anterior)} no mês passado ({((c['t']/anterior)-1)*100:.0f}% maior). Confere se está tudo certo."})

    for n in conn.execute("SELECT id, nome FROM negocios WHERE user_id = ?", (uid,)).fetchall():
        ultima = conn.execute(
            """SELECT MAX(data) AS d FROM transacoes
               WHERE user_id = ? AND negocio_id = ?""", (uid, n["id"])).fetchone()["d"]
        if ultima:
            dias_parado = (hoje_dt - datetime.strptime(ultima, "%Y-%m-%d")).days
            if dias_parado >= 45:
                insights.append({"nivel": "atencao", "icone": "&#128164;",
                                 "titulo": "Negócio quieto: " + n["nome"],
                                 "texto": f"{dias_parado} dias sem nenhum lançamento. Tá operando ou precisa de atenção?"})

    ruins = conn.execute(
        """SELECT nome, valor_investido, valor_atual FROM investimentos
           WHERE user_id = ? AND status != 'encerrado' AND valor_atual > 0
           AND valor_atual < valor_investido * 0.9""", (uid,)).fetchall()
    for i in ruins:
        pct = (i["valor_atual"] / i["valor_investido"] - 1) * 100
        insights.append({"nivel": "critico", "icone": "&#128201;",
                         "titulo": "Investimento caindo: " + i["nome"],
                         "texto": f"{pct:.0f}% abaixo do aplicado ({fmt_br(i['valor_investido'])} → {fmt_br(i['valor_atual'])}). Reavalia a posição."})

    if not insights:
        insights.append({"nivel": "ok", "icone": "&#9989;",
                         "titulo": "Tudo sob controle!",
                         "texto": "Nenhum alerta encontrado hoje. Metas, clientes, gastos e investimentos estão saudáveis."})

    conn.close()
    return jsonify(insights)

def fmt_br(v):
    return ("R$ {:,.2f}".format(float(v))).replace(",", "X").replace(".", ",").replace("X", ".")

@app.route("/api/ia/perguntar", methods=["POST"])
@login_required
def ia_perguntar():
    uid = session["user_id"]
    dados = request.get_json() or {}
    pergunta = sem_acento((dados.get("pergunta") or "").lower())
    conn = get_connection()

    mes_passado_ref = any(p in pergunta for p in ["mes passado", "mes anterior", "ultimo mes"])
    mes = somar_um_mes(datetime.now().strftime("%Y-%m") + "-01")[:7] if mes_passado_ref \
        else datetime.now().strftime("%Y-%m")
    nome_periodo = "no mês passado" if mes_passado_ref else "este mês"

    def soma(tipo):
        return conn.execute(
            "SELECT COALESCE(SUM(valor), 0) AS v FROM transacoes WHERE user_id=? AND tipo=? AND substr(data,1,7)=?",
            (uid, tipo, mes)).fetchone()["v"]

    def conta(tabela):
        return conn.execute(
            "SELECT COUNT(*) AS q FROM {} WHERE user_id = ?".format(tabela), (uid,)).fetchone()["q"]

    resposta = None

    if any(p in pergunta for p in ["faturei", "faturamento", "receita", "recebi", "vendi"]):
        resposta = f"Você faturou **{fmt_br(soma('receita'))}** {nome_periodo}."
    elif any(p in pergunta for p in ["gastei", "gasto", "despesa", "despesas"]):
        resposta = f"Você gastou **{fmt_br(soma('despesa'))}** {nome_periodo}."
    elif any(p in pergunta for p in ["saldo", "lucro", "lucratividade", "sobrou"]):
        rec, desp = soma("receita"), soma("despesa")
        saldo = rec - desp
        margem = (saldo / rec * 100) if rec else 0
        resposta = f"Saldo {nome_periodo}: **{fmt_br(saldo)}** (receitas {fmt_br(rec)} − despesas {fmt_br(desp)}), margem de **{margem:.0f}%**."
    elif any(p in pergunta for p in ["melhor cliente", "maior cliente", "cliente mais valioso", "quem mais paga"]):
        row = conn.execute(
            """SELECT c.nome, SUM(t.valor) AS total FROM transacoes t
               JOIN contatos c ON c.id = t.contato_id
               WHERE t.user_id = ? AND t.tipo = 'receita'
               GROUP BY c.nome ORDER BY total DESC LIMIT 1""", (uid,)).fetchone()
        resposta = ("Seu melhor cliente é **{}**, com {} em receitas registradas.".format(row["nome"], fmt_br(row["total"]))
                    if row else "Ainda não há receitas vinculadas a clientes. Marque o cliente ao registrar receitas!")
    elif any(p in pergunta for p in ["negocio lucrativo", "melhor negocio", "mais lucra"]):
        row = conn.execute(
            """SELECT n.nome,
                      SUM(CASE WHEN t.tipo='receita' THEN t.valor ELSE 0 END) -
                      SUM(CASE WHEN t.tipo='despesa' THEN t.valor ELSE 0 END) AS resultado
               FROM negocios n LEFT JOIN transacoes t ON t.negocio_id = n.id
               WHERE n.user_id = ? GROUP BY n.id ORDER BY resultado DESC LIMIT 1""", (uid,)).fetchone()
        resposta = ("O negócio mais lucrativo é **{}**, com resultado de {}.".format(row["nome"], fmt_br(row["resultado"]))
                    if row else "Cadastre negócios e lançamentos para eu analisar.")
    elif "meta" in pergunta:
        metas = conn.execute(
            "SELECT nome, meta_mensal FROM negocios WHERE user_id = ? AND meta_mensal > 0", (uid,)).fetchall()
        if not metas:
            resposta = "Você não definiu metas ainda. Defina uma meta mensal num negócio que eu monitoro pra você!"
        else:
            partes = []
            for m in metas:
                rec = conn.execute(
                    """SELECT COALESCE(SUM(valor),0) AS v FROM transacoes
                       WHERE user_id=? AND tipo='receita' AND negocio_id=
                       (SELECT id FROM negocios WHERE user_id=? AND nome=?) AND substr(data,1,7)=?""",
                    (uid, uid, m["nome"], mes)).fetchone()["v"]
                partes.append("{}: {} de {}".format(m["nome"], fmt_br(rec), fmt_br(m["meta_mensal"])))
            resposta = "Metas este mês — " + " · ".join(partes) + "."
    elif any(p in pergunta for p in ["atrasado", "inadimplen", "nao pagou", "devedor"]):
        resposta = "Abra a aba **Mapa** e veja a tabela 'Contratos e valores' — os clientes com bolinha vermelha estão sem pagar este mês. Também mostro isso na Análise Inteligente acima!"
    elif any(p in pergunta for p in ["quantos contatos", "quantos clientes", "minha rede"]):
        resposta = f"Você tem **{conta('contatos')} contatos** e **{conta('vinculos')} vínculos** na rede, movimentando {fmt_br(conn.execute('SELECT COALESCE(SUM(valor),0) AS v FROM vinculos WHERE user_id=?',(uid,)).fetchone()['v'])} em contratos."
    elif any(p in pergunta for p in ["quantos funcionarios", "funcionarios", "equipe"]):
        resposta = f"Você tem **{conta('funcionarios')} funcionários** cadastrados."
    elif any(p in pergunta for p in ["quantos negocios", "meus negocios"]):
        resposta = f"Você tem **{conta('negocios')} negócios** cadastrados."
    elif any(p in pergunta for p in ["oi", "ola", "bom dia", "boa tarde", "boa noite", "eae"]):
        resposta = ("Olá! Sou o assistente da Gestão Orus. Posso te dizer quanto você faturou, gastou, "
                   "seu saldo, seu melhor cliente, o negócio mais lucrativo, como estão as metas... Pergunta algo!")
    elif any(p in pergunta for p in ["ajuda", "o que voce faz", "comandos"]):
        resposta = ("Experimente perguntar: *quanto faturei esse mês?* · *quanto gastei?* · *qual meu saldo?* · "
                    "*quem é meu melhor cliente?* · *qual negócio mais lucrativo?* · *como estão as metas?* · "
                    *"quantos contatos tenho?*")

    if resposta is None:
        resposta = ("Não entendi essa ainda. Tente perguntas como *quanto faturei esse mês*, "
                    "*qual meu melhor cliente* ou *como estão as metas*. Estou aprendendo!")

    conn.close()
    return jsonify({"resposta": resposta})

# ---------- Error handlers globais ----------
@app.errorhandler(404)
def not_found(e):
    return jsonify({"erro": "Recurso nao encontrado."}), 404

@app.errorhandler(405)
def method_not_allowed(e):
    return jsonify({"erro": "Metodo nao permitido."}), 405

@app.errorhandler(500)
def internal_error(e):
    app.logger.error("Erro interno: %s", str(e))
    return jsonify({"erro": "Erro interno do servidor."}), 500

@app.errorhandler(Exception)
def handle_exception(e):
    app.logger.error("Excecao nao tratada: %s", str(e), exc_info=True)
    return jsonify({"erro": "Erro inesperado. Tente novamente."}), 500

if __name__ == "__main__":
    init_db()
    app.run(host="127.0.0.1", port=5000, debug=False, threaded=True)
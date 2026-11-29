# -*- coding: utf-8 -*-
"""Blueprint de autenticacao."""
from flask import Blueprint, jsonify, request, session
from functools import wraps
from datetime import datetime, timedelta

from utils import login_required, get_connection, now, MAX_LOGIN_ATTEMPTS, LOCKOUT_MINUTES
from validation import validar, LoginSchema, RegistrarSchema
from csrf import gerar_csrf_token
from werkzeug.security import generate_password_hash, check_password_hash

auth_bp = Blueprint("auth", __name__)

# Rate limiting state
_login_attempts = {}


def _check_rate_limit(key):
    now_ts = datetime.now().timestamp()
    entry = _login_attempts.get(key)
    if not entry:
        return False, 0
    if entry["locked_until"] and now_ts < entry["locked_until"]:
        return True, int(entry["locked_until"] - now_ts)
    if entry["locked_until"] and now_ts >= entry["locked_until"]:
        del _login_attempts[key]
        return False, 0
    return False, 0


def _registrar_falha_login(key):
    now_ts = datetime.now().timestamp()
    entry = _login_attempts.get(key, {"falhas": 0, "locked_until": 0})
    entry["falhas"] += 1
    if entry["falhas"] >= MAX_LOGIN_ATTEMPTS:
        entry["locked_until"] = now_ts + (LOCKOUT_MINUTES * 60)
    _login_attempts[key] = entry
    return entry


def _limpar_falhas_login(key):
    _login_attempts.pop(key, None)


@auth_bp.route("/api/registrar", methods=["POST"])
def registrar():
    dados = request.get_json() or {}
    dados_validos, erro_val = validar(RegistrarSchema, dados)
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    nome = dados_validos["nome"].strip()
    username = dados_validos["username"].strip()
    senha = dados_validos["senha"]

    conn = get_connection()
    existe = conn.execute(
        "SELECT id FROM usuarios WHERE username = ?", (username,)
    ).fetchone()
    if existe:
        conn.close()
        return jsonify({"erro": "Este usuario ja esta cadastrado."}), 409

    cur = conn.execute(
        "INSERT INTO usuarios (nome, username, senha_hash, criado_em) VALUES (?, ?, ?, ?)",
        (nome, username, generate_password_hash(senha), now()),
    )
    conn.commit()
    novo_id = cur.lastrowid
    conn.close()
    return jsonify({"ok": True, "mensagem": "Cadastro realizado com sucesso!", "id": novo_id})


@auth_bp.route("/api/login", methods=["POST"])
def login():
    dados = request.get_json() or {}
    dados_validos, erro_val = validar(LoginSchema, dados)
    if erro_val:
        return jsonify({"erro": "Dados invalidos: " + erro_val}), 400
    username = dados_validos["username"].strip()
    senha = dados_validos["senha"]

    client_ip = request.remote_addr or "unknown"
    rate_key = client_ip + ":" + username
    bloqueado, restante = _check_rate_limit(rate_key)
    if bloqueado:
        minutos = (restante // 60) + 1
        return jsonify({"erro": "Muitas tentativas. Tente novamente em " + str(minutos) + " minuto(s)."}), 429

    conn = get_connection()
    user = conn.execute(
        "SELECT * FROM usuarios WHERE username = ?", (username,)
    ).fetchone()
    conn.close()

    if not user or not check_password_hash(user["senha_hash"], senha):
        entry = _registrar_falha_login(rate_key)
        restantes = MAX_LOGIN_ATTEMPTS - entry["falhas"]
        if entry.get("locked_until", 0) > 0:
            return jsonify({"erro": "Conta bloqueada por " + str(LOCKOUT_MINUTES) + " minutos apos " + str(MAX_LOGIN_ATTEMPTS) + " tentativas erradas."}), 429
        return jsonify({"erro": "Usuario ou senha incorretos. " + str(restantes) + " tentativa(s) restante(s)."}), 401

    _limpar_falhas_login(rate_key)
    session.clear()
    session["user_id"] = user["id"]
    session["username"] = user["username"]
    session["nome"] = user["nome"]
    session["last_activity"] = datetime.now().isoformat()
    session.permanent = True
    return jsonify({"ok": True, "usuario": user["nome"]})


@auth_bp.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"ok": True})


@auth_bp.route("/api/me")
def me():
    if "user_id" not in session:
        return jsonify({"autenticado": False}), 200
    conn = get_connection()
    user = conn.execute(
        "SELECT id, nome, username FROM usuarios WHERE id = ?", (session["user_id"],)
    ).fetchone()
    conn.close()
    if not user:
        session.clear()
        return jsonify({"autenticado": False}), 200
    return jsonify({"autenticado": True, "id": user["id"], "nome": user["nome"],
                    "username": user["username"], "csrf_token": gerar_csrf_token()})


@auth_bp.route("/api/alterar-senha", methods=["POST"])
@login_required
def alterar_senha():
    dados = request.get_json() or {}
    senha_atual = dados.get("senha_atual") or ""
    nova_senha = dados.get("nova_senha") or ""

    if len(nova_senha) < 6:
        return jsonify({"erro": "A nova senha deve ter pelo menos 6 caracteres."}), 400

    conn = get_connection()
    user = conn.execute(
        "SELECT * FROM usuarios WHERE id = ?", (session["user_id"],)
    ).fetchone()

    if not user or not check_password_hash(user["senha_hash"], senha_atual):
        conn.close()
        return jsonify({"erro": "Senha atual incorreta."}), 401
    if check_password_hash(user["senha_hash"], nova_senha):
        conn.close()
        return jsonify({"erro": "A nova senha deve ser diferente da atual."}), 400

    conn.execute(
        "UPDATE usuarios SET senha_hash = ? WHERE id = ?",
        (generate_password_hash(nova_senha), session["user_id"]),
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "mensagem": "Senha alterada com sucesso."})

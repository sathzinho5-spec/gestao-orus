# -*- coding: utf-8 -*-
"""CSRF protection para o Gestor Orus."""
import os
import secrets
from functools import wraps
from flask import session, request, jsonify


def gerar_csrf_token():
    """Gera um token CSRF e armazena na sessao."""
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_hex(32)
    return session["csrf_token"]


def validar_csrf():
    """Valida o token CSRF em requisicoes mutantes."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return True
    token = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token")
    if not token or token != session.get("csrf_token"):
        return False
    return True


def csrf_required(f):
    """Decorator para proteger endpoints mutantes."""
    @wraps(f)
    def wrapper(*args, **kwargs):
        if not validar_csrf():
            return jsonify({"erro": "Token CSRF invalido ou ausente."}), 403
        return f(*args, **kwargs)
    return wrapper

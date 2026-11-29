# -*- coding: utf-8 -*-
"""Utilitarios compartilhados entre blueprints."""
import os
import io
import csv
import json
import calendar
import unicodedata
from functools import wraps
from datetime import datetime, timedelta

from flask import jsonify, request, session, send_from_directory
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename

from database import get_connection, now
from validation import validar

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
DATA_DIR = os.path.join(BASE_DIR, "..", "data")
FOTOS_DIR = os.path.join(DATA_DIR, "fotos")
ANEXOS_DIR = os.path.join(DATA_DIR, "anexos")
ALLOWED_EXT = {"pdf", "png", "jpg", "jpeg", "webp"}
ALLOWED_ANEXO = ALLOWED_EXT

MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_MINUTES = 15
SESSION_TIMEOUT_MINUTES = 30


def parse_float(valor):
    if valor is None:
        return 0.0
    s = str(valor).strip().replace(" ", "")
    if not s:
        return 0.0
    try:
        if "," in s:
            s = s.replace(".", "").replace(",", ".")
            return float(s)
        if "." in s:
            partes = s.split(".")
            if len(partes) > 1 and all(len(p) == 3 for p in partes[1:]):
                s = s.replace(".", "")
            return float(s)
        return float(s)
    except (TypeError, ValueError):
        return 0.0


def login_required(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"erro": "Nao autenticado"}), 401
        return f(*args, **kwargs)
    return wrapper


def dados_ou_form():
    """Aceita corpo JSON ou multipart/form-data nos POSTs."""
    if request.form:
        return {chave: request.form.get(chave) for chave in request.form}
    return request.get_json(silent=True) or {}


def salvar_foto(arquivo):
    if not arquivo or not arquivo.filename:
        return ""
    ext = arquivo.filename.rsplit(".", 1)[-1].lower()
    if ext not in ALLOWED_EXT:
        return ""
    os.makedirs(FOTOS_DIR, exist_ok=True)
    nome = secure_filename(arquivo.filename)
    caminho = os.path.join(FOTOS_DIR, nome)
    arquivo.save(caminho)
    return nome


def registrar_log(acao, entidade="", nome="", detalhes=""):
    try:
        conn = get_connection()
        conn.execute(
            "INSERT INTO logs (user_id, acao, entidade, nome, detalhes, criado_em) VALUES (?, ?, ?, ?, ?, ?)",
            (session.get("user_id"), acao, entidade, nome, detalhes, now()),
        )
        conn.commit()
        conn.close()
    except Exception:
        pass

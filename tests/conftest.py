# -*- coding: utf-8 -*-
"""Configuracao de testes para o Gestor Orus."""
import os
import sys
import tempfile
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

os.environ["SECRET_KEY"] = "test-secret-key-for-testing-only"
os.environ["FLASK_ENV"] = "testing"

import database
import app as app_module
from blueprints import auth as auth_module

from app import app


@pytest.fixture
def db_path():
    """Cria um banco temporario para cada teste."""
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    os.remove(path)
    database.DB_PATH = path
    database.DATA_DIR = os.path.dirname(path)
    database.init_db()
    auth_module._login_attempts.clear()
    yield path
    try:
        os.remove(path)
    except OSError:
        pass


@pytest.fixture
def client(db_path):
    """Cliente de teste Flask."""
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


@pytest.fixture
def usuario_teste(client):
    """Cria um usuario de teste."""
    client.post("/api/registrar", json={
        "nome": "Usuario Teste",
        "username": "testuser",
        "senha": "senha123",
    })
    return {"username": "testuser", "senha": "senha123"}


@pytest.fixture
def logado(client, usuario_teste):
    """Faz login e retorna o client autenticado."""
    client.post("/api/login", json=usuario_teste)
    return client

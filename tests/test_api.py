# -*- coding: utf-8 -*-
"""Testes para o Gestor Orus."""
import pytest


class TestAutenticacao:
    def test_registrar_sucesso(self, client):
        res = client.post("/api/registrar", json={
            "nome": "Novo Usuario",
            "username": "novouser",
            "senha": "senha123",
        })
        assert res.status_code == 200
        data = res.get_json()
        assert data["ok"] is True

    def test_registrar_username_duplicado(self, client, usuario_teste):
        res = client.post("/api/registrar", json={
            "nome": "Outro",
            "username": "testuser",
            "senha": "senha123",
        })
        assert res.status_code == 409

    def test_registrar_senha_curta(self, client):
        res = client.post("/api/registrar", json={
            "nome": "Test",
            "username": "test2",
            "senha": "123",
        })
        assert res.status_code == 400
        assert "senha" in res.get_json()["erro"].lower()

    def test_registrar_campos_vazios(self, client):
        res = client.post("/api/registrar", json={
            "nome": "",
            "username": "",
            "senha": "",
        })
        assert res.status_code == 400

    def test_login_sucesso(self, client, usuario_teste):
        res = client.post("/api/login", json=usuario_teste)
        assert res.status_code == 200
        assert res.get_json()["ok"] is True

    def test_login_senha_errada(self, client, usuario_teste):
        res = client.post("/api/login", json={
            "username": "testuser",
            "senha": "senha_errada",
        })
        assert res.status_code == 401

    def test_login_usuario_inexistente(self, client):
        res = client.post("/api/login", json={
            "username": "naoexiste",
            "senha": "senha123",
        })
        assert res.status_code == 401

    def test_me_sem_login(self, client):
        res = client.get("/api/me")
        assert res.status_code == 200
        assert res.get_json().get("autenticado") is False

    def test_me_com_login(self, logado):
        res = logado.get("/api/me")
        assert res.status_code == 200
        data = res.get_json()
        assert data.get("username") == "testuser" or data.get("autenticado") is True

    def test_logout(self, logado):
        res = logado.post("/api/logout")
        assert res.status_code == 200
        # Apos logout, /api/me deve retornar 401
        res2 = logado.get("/api/me")
        assert res2.status_code == 200
        assert res2.get_json().get("autenticado") is False


class TestNegocios:
    def test_criar_negocio(self, logado):
        res = logado.post("/api/negocios", json={
            "nome": "Meu Negocio",
            "tipo": "digital",
            "segmento": "Tecnologia",
            "investimento_inicial": 1000.0,
        })
        assert res.status_code == 201
        data = res.get_json()
        assert "id" in data

    def test_criar_negocio_sem_nome(self, logado):
        res = logado.post("/api/negocios", json={
            "nome": "",
            "tipo": "digital",
        })
        assert res.status_code == 400

    def test_criar_negocio_tipo_invalido(self, logado):
        res = logado.post("/api/negocios", json={
            "nome": "Teste",
            "tipo": "invalido",
        })
        assert res.status_code == 400

    def test_listar_negocios(self, logado):
        logado.post("/api/negocios", json={"nome": "Negocio 1", "tipo": "digital"})
        logado.post("/api/negocios", json={"nome": "Negocio 2", "tipo": "fisico"})
        res = logado.get("/api/negocios")
        assert res.status_code == 200
        data = res.get_json()
        assert len(data["items"]) == 2

    def test_negocio_isolado_por_usuario(self, client):
        # Cria dois usuarios
        client.post("/api/registrar", json={"nome": "User1", "username": "user1", "senha": "senha123"})
        client.post("/api/registrar", json={"nome": "User2", "username": "user2", "senha": "senha123"})
        # User1 cria negocio
        client.post("/api/login", json={"username": "user1", "senha": "senha123"})
        client.post("/api/negocios", json={"nome": "Negocio User1", "tipo": "digital"})
        client.post("/api/logout")
        # User2 nao deve ver o negocio de User1
        client.post("/api/login", json={"username": "user2", "senha": "senha123"})
        res = client.get("/api/negocios")
        assert res.status_code == 200
        assert len(res.get_json()["items"]) == 0


class TestTransacoes:
    def test_criar_receita(self, logado):
        # Cria negocio primeiro
        res_neg = logado.post("/api/negocios", json={"nome": "Neg", "tipo": "digital"})
        negocio_id = res_neg.get_json()["id"]
        res = logado.post("/api/transacoes", json={
            "tipo": "receita",
            "categoria": "Vendas",
            "valor": 100.50,
            "data": "2026-01-15",
            "negocio_id": negocio_id,
        })
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_despesa(self, logado):
        res = logado.post("/api/transacoes", json={
            "tipo": "despesa",
            "categoria": "Aluguel",
            "valor": 500.0,
            "data": "2026-01-10",
        })
        assert res.status_code == 201

    def test_transacao_valor_negativo(self, logado):
        res = logado.post("/api/transacoes", json={
            "tipo": "receita",
            "categoria": "Teste",
            "valor": -10,
            "data": "2026-01-01",
        })
        assert res.status_code == 400

    def test_transacao_tipo_invalido(self, logado):
        res = logado.post("/api/transacoes", json={
            "tipo": "invalido",
            "categoria": "Teste",
            "valor": 100,
            "data": "2026-01-01",
        })
        assert res.status_code == 400

    def test_financeiro_resumo(self, logado):
        logado.post("/api/transacoes", json={"tipo": "receita", "categoria": "Vendas", "valor": 200, "data": "2026-01-15"})
        logado.post("/api/transacoes", json={"tipo": "despesa", "categoria": "Custo", "valor": 50, "data": "2026-01-15"})
        res = logado.get("/api/financeiro/resumo?mes=2026-01")
        assert res.status_code == 200
        data = res.get_json()
        assert data["receitas"] == 200
        assert data["despesas"] == 50
        assert data["saldo"] == 150


class TestSeguranca:
    def test_rate_limiting(self, client):
        for i in range(5):
            client.post("/api/login", json={"username": "ratetest", "senha": "errada"})
        res = client.post("/api/login", json={"username": "ratetest", "senha": "errada"})
        assert res.status_code == 429

    def test_endpoint_protegido_sem_login(self, client):
        res = client.get("/api/negocios")
        assert res.status_code == 401

    def test_validacao_negocio(self, logado):
        res = logado.post("/api/negocios", json={"nome": "X", "tipo": "invalido"})
        assert res.status_code == 400
        assert "tipo" in res.get_json()["erro"]


class TestHealthCheck:
    def test_index(self, client):
        res = client.get("/")
        assert res.status_code == 200

    def test_me_sem_auth(self, client):
        res = client.get("/api/me")
        assert res.status_code == 200
        assert res.get_json().get("autenticado") is False

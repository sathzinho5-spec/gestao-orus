# -*- coding: utf-8 -*-
"""Testes adicionais para endpoints restantes do Gestor Orus."""
import pytest


class TestNichos:
    def test_criar_nicho(self, logado):
        res = logado.post("/api/nichos", json={"nome": "Tecnologia", "cor": "#ff0000"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_nicho_sem_nome(self, logado):
        res = logado.post("/api/nichos", json={"nome": ""})
        assert res.status_code == 400

    def test_listar_nichos(self, logado):
        logado.post("/api/nichos", json={"nome": "Nicho1"})
        logado.post("/api/nichos", json={"nome": "Nicho2"})
        res = logado.get("/api/nichos")
        assert res.status_code == 200
        assert len(res.get_json()) == 2

    def test_excluir_nicho(self, logado):
        res = logado.post("/api/nichos", json={"nome": "Para Excluir"})
        nid = res.get_json()["id"]
        res2 = logado.delete(f"/api/nichos/{nid}")
        assert res2.status_code == 200


class TestEstrategias:
    def test_criar_estrategia(self, logado):
        res = logado.post("/api/estrategias", json={"titulo": "Estrategia Teste", "tipo": "Marketing", "etapa": "planejamento"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_estrategia_sem_titulo(self, logado):
        res = logado.post("/api/estrategias", json={"titulo": ""})
        assert res.status_code == 400

    def test_listar_estrategias(self, logado):
        logado.post("/api/estrategias", json={"titulo": "Estr1"})
        logado.post("/api/estrategias", json={"titulo": "Estr2"})
        res = logado.get("/api/estrategias")
        assert res.status_code == 200
        assert len(res.get_json()) == 2


class TestCripto:
    def test_criar_cripto(self, logado):
        res = logado.post("/api/cripto", json={"moeda": "BTC", "quantidade": 0.5, "preco_medio": 50000})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_cripto_sem_moeda(self, logado):
        res = logado.post("/api/cripto", json={"moeda": ""})
        assert res.status_code == 400

    def test_listar_cripto(self, logado):
        logado.post("/api/cripto", json={"moeda": "BTC"})
        logado.post("/api/cripto", json={"moeda": "ETH"})
        res = logado.get("/api/cripto")
        assert res.status_code == 200
        assert len(res.get_json()) == 2


class TestRigs:
    def test_criar_rig(self, logado):
        res = logado.post("/api/rigs", json={"nome": "Rig 1", "moeda": "BTC", "hashrate": 100, "hashrate_unidade": "TH/s"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_rig_sem_nome(self, logado):
        res = logado.post("/api/rigs", json={"nome": ""})
        assert res.status_code == 400

    def test_listar_rigs(self, logado):
        logado.post("/api/rigs", json={"nome": "Rig1"})
        logado.post("/api/rigs", json={"nome": "Rig2"})
        res = logado.get("/api/rigs")
        assert res.status_code == 200
        assert len(res.get_json()) == 2


class TestCanais:
    def test_criar_canal(self, logado):
        res = logado.post("/api/canais", json={"nome": "Meu Canal", "plataforma": "YouTube", "formato": "Video"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_canal_sem_nome(self, logado):
        res = logado.post("/api/canais", json={"nome": ""})
        assert res.status_code == 400

    def test_listar_canais(self, logado):
        logado.post("/api/canais", json={"nome": "Canal1"})
        logado.post("/api/canais", json={"nome": "Canal2"})
        res = logado.get("/api/canais")
        assert res.status_code == 200
        assert len(res.get_json()) == 2


class TestVinculos:
    def test_listar_vinculos(self, logado):
        res = logado.get("/api/vinculos")
        assert res.status_code == 200


class TestAnexos:
    def test_listar_anexos_sem_negocio(self, logado):
        res = logado.get("/api/negocios/999/anexos")
        assert res.status_code in (200, 404)


class TestBackup:
    def test_exportar_backup(self, logado):
        res = logado.get("/api/backup")
        assert res.status_code == 200
        assert res.content_type == "application/json"

    def test_logs(self, logado):
        res = logado.get("/api/logs")
        assert res.status_code == 200
        data = res.get_json()
        assert isinstance(data.get("registros", data), list) or isinstance(data, list)


class TestNegociosExtra:
    def test_detalhe_negocio(self, logado):
        res = logado.post("/api/negocios", json={"nome": "Neg Detalhe", "tipo": "digital"})
        nid = res.get_json()["id"]
        res2 = logado.get(f"/api/negocios/{nid}")
        assert res2.status_code == 200
        assert res2.get_json()["nome"] == "Neg Detalhe"

    def test_editar_negocio(self, logado):
        res = logado.post("/api/negocios", json={"nome": "Neg Editar", "tipo": "digital"})
        nid = res.get_json()["id"]
        res2 = logado.put(f"/api/negocios/{nid}", json={"nome": "Neg Editado", "tipo": "fisico"})
        assert res2.status_code == 200

    def test_excluir_negocio(self, logado):
        res = logado.post("/api/negocios", json={"nome": "Neg Excluir", "tipo": "digital"})
        nid = res.get_json()["id"]
        res2 = logado.delete(f"/api/negocios/{nid}")
        assert res2.status_code == 200
        res3 = logado.get(f"/api/negocios/{nid}")
        assert res3.status_code == 404

    def test_negocio_nao_encontrado(self, logado):
        res = logado.get("/api/negocios/99999")
        assert res.status_code == 404


class TestInvestimentosExtra:
    def test_editar_investimento(self, logado):
        res = logado.post("/api/investimentos", json={"nome": "Inv Editar"})
        iid = res.get_json()["id"]
        res2 = logado.put(f"/api/investimentos/{iid}", json={"nome": "Inv Editado", "valor_atual": 1500})
        assert res2.status_code == 200

    def test_excluir_investimento(self, logado):
        res = logado.post("/api/investimentos", json={"nome": "Inv Excluir"})
        iid = res.get_json()["id"]
        res2 = logado.delete(f"/api/investimentos/{iid}")
        assert res2.status_code == 200


class TestContatosExtra:
    def test_editar_contato(self, logado):
        res = logado.post("/api/contatos", json={"nome": "Contato Editar"})
        cid = res.get_json()["id"]
        res2 = logado.put(f"/api/contatos/{cid}", json={"nome": "Contato Editado", "telefone": "11999999999"})
        assert res2.status_code == 200

    def test_excluir_contato(self, logado):
        res = logado.post("/api/contatos", json={"nome": "Contato Excluir"})
        cid = res.get_json()["id"]
        res2 = logado.delete(f"/api/contatos/{cid}")
        assert res2.status_code == 200


class TestTransacoesExtra:
    def test_excluir_transacao(self, logado):
        res = logado.post("/api/transacoes", json={"tipo": "receita", "categoria": "Teste", "valor": 100, "data": "2026-01-15"})
        tid = res.get_json()["id"]
        res2 = logado.delete(f"/api/transacoes/{tid}")
        assert res2.status_code == 200

    def test_filtrar_por_tipo(self, logado):
        logado.post("/api/transacoes", json={"tipo": "receita", "categoria": "Vendas", "valor": 100, "data": "2026-01-15"})
        logado.post("/api/transacoes", json={"tipo": "despesa", "categoria": "Custo", "valor": 50, "data": "2026-01-15"})
        res = logado.get("/api/transacoes?tipo=receita")
        assert res.status_code == 200
        data = res.get_json()
        items = data.get("items", data) if isinstance(data, dict) else data
        assert len(items) == 1
        assert items[0]["tipo"] == "receita"

    def test_filtrar_por_mes(self, logado):
        logado.post("/api/transacoes", json={"tipo": "receita", "categoria": "Vendas", "valor": 100, "data": "2026-01-15"})
        logado.post("/api/transacoes", json={"tipo": "receita", "categoria": "Vendas", "valor": 200, "data": "2026-02-15"})
        res = logado.get("/api/transacoes?mes=2026-01")
        assert res.status_code == 200
        data = res.get_json()
        items = data.get("items", data) if isinstance(data, dict) else data
        assert len(items) == 1


class TestFuncionariosExtra:
    def test_bater_ponto(self, logado):
        res = logado.post("/api/funcionarios", data={"nome": "Func Ponto"})
        fid = res.get_json()["id"]
        res2 = logado.post(f"/api/funcionarios/{fid}/ponto", json={"data": "2026-01-15", "hora_entrada": "08:00", "hora_saida": "17:00"})
        assert res2.status_code == 200

    def test_listar_pontos(self, logado):
        res = logado.post("/api/funcionarios", data={"nome": "Func Pontos"})
        fid = res.get_json()["id"]
        logado.post(f"/api/funcionarios/{fid}/ponto", json={"data": "2026-01-15", "hora_entrada": "08:00"})
        res2 = logado.get(f"/api/funcionarios/{fid}/pontos")
        assert res2.status_code == 200
        assert len(res2.get_json()) >= 1

    def test_excluir_funcionario(self, logado):
        res = logado.post("/api/funcionarios", data={"nome": "Func Excluir"})
        fid = res.get_json()["id"]
        res2 = logado.delete(f"/api/funcionarios/{fid}")
        assert res2.status_code == 200


class TestNegociosExtra2:
    def test_negocio_isolado_por_usuario(self, client):
        client.post("/api/registrar", json={"nome": "User1", "username": "user1b", "senha": "senha123"})
        client.post("/api/registrar", json={"nome": "User2", "username": "user2b", "senha": "senha123"})
        client.post("/api/login", json={"username": "user1b", "senha": "senha123"})
        client.post("/api/negocios", json={"nome": "Negocio User1", "tipo": "digital"})
        client.post("/api/logout")
        client.post("/api/login", json={"username": "user2b", "senha": "senha123"})
        res = client.get("/api/negocios")
        assert res.status_code == 200
        data = res.get_json()
        items = data.get("items", data) if isinstance(data, dict) else data
        assert len(items) == 0

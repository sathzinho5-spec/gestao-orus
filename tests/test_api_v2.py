# -*- coding: utf-8 -*-
"""Testes adicionais para o Gestor Orus."""
import pytest


class TestFuncionarios:
    def test_criar_funcionario(self, logado):
        res = logado.post("/api/funcionarios", data={"nome": "Joao", "funcao": "Eletricista", "salario": "2000"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_funcionario_sem_nome(self, logado):
        res = logado.post("/api/funcionarios", data={"nome": ""})
        assert res.status_code == 400

    def test_listar_funcionarios(self, logado):
        logado.post("/api/funcionarios", data={"nome": "Func1"})
        logado.post("/api/funcionarios", data={"nome": "Func2"})
        res = logado.get("/api/funcionarios")
        assert res.status_code == 200
        assert len(res.get_json()) == 2

    def test_excluir_funcionario(self, logado):
        res = logado.post("/api/funcionarios", data={"nome": "Para Excluir"})
        fid = res.get_json()["id"]
        res2 = logado.delete(f"/api/funcionarios/{fid}")
        assert res2.status_code == 200


class TestVeiculos:
    def test_criar_veiculo(self, logado):
        res = logado.post("/api/veiculos", data={"modelo": "Fiat Uno", "propriedade": "proprio", "placa": "ABC-1234"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_veiculo_sem_modelo(self, logado):
        res = logado.post("/api/veiculos", data={"modelo": "", "propriedade": "proprio"})
        assert res.status_code == 400

    def test_criar_veiculo_propriedade_invalida(self, logado):
        res = logado.post("/api/veiculos", data={"modelo": "Carro", "propriedade": "invalido"})
        assert res.status_code == 400

    def test_listar_veiculos(self, logado):
        logado.post("/api/veiculos", data={"modelo": "Carro1", "propriedade": "proprio"})
        logado.post("/api/veiculos", data={"modelo": "Carro2", "propriedade": "alugado"})
        res = logado.get("/api/veiculos")
        assert res.status_code == 200
        assert len(res.get_json()["items"]) == 2


class TestContatos:
    def test_criar_contato(self, logado):
        res = logado.post("/api/contatos", json={"nome": "Joao Silva", "telefone": "11999999999", "email": "joao@test.com"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_contato_sem_nome(self, logado):
        res = logado.post("/api/contatos", json={"nome": ""})
        assert res.status_code == 400

    def test_listar_contatos(self, logado):
        logado.post("/api/contatos", json={"nome": "Contato1"})
        logado.post("/api/contatos", json={"nome": "Contato2"})
        res = logado.get("/api/contatos")
        assert res.status_code == 200
        assert len(res.get_json()["items"]) == 2

    def test_contatos_paginacao(self, logado):
        for i in range(5):
            logado.post("/api/contatos", json={"nome": f"Contato {i}"})
        res = logado.get("/api/contatos?page=1&per_page=2")
        assert res.status_code == 200
        data = res.get_json()
        assert len(data["items"]) == 2
        assert data["total"] == 5
        assert data["page"] == 1


class TestReunioes:
    def test_criar_reuniao(self, logado):
        res = logado.post("/api/reunioes", json={"titulo": "Reuniao Teste", "data": "2026-01-15", "hora": "14:00"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_reuniao_sem_titulo(self, logado):
        res = logado.post("/api/reunioes", json={"titulo": "", "data": "2026-01-15"})
        assert res.status_code == 400

    def test_listar_reunioes(self, logado):
        logado.post("/api/reunioes", json={"titulo": "Reuniao 1", "data": "2026-01-15"})
        logado.post("/api/reunioes", json={"titulo": "Reuniao 2", "data": "2026-01-16"})
        res = logado.get("/api/reunioes")
        assert res.status_code == 200
        assert len(res.get_json()["items"]) == 2


class TestVeiculos:
    def test_criar_veiculo(self, logado):
        res = logado.post("/api/veiculos", data={"modelo": "Fiat Uno", "propriedade": "proprio", "placa": "ABC-1234"})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_veiculo_sem_modelo(self, logado):
        res = logado.post("/api/veiculos", data={"modelo": "", "propriedade": "proprio"})
        assert res.status_code == 400

    def test_listar_veiculos(self, logado):
        logado.post("/api/veiculos", data={"modelo": "Carro1", "propriedade": "proprio"})
        logado.post("/api/veiculos", data={"modelo": "Carro2", "propriedade": "alugado"})
        res = logado.get("/api/veiculos")
        assert res.status_code == 200
        assert len(res.get_json()["items"]) == 2


class TestInvestimentos:
    def test_criar_investimento(self, logado):
        res = logado.post("/api/investimentos", json={"nome": "Tesouro Direto", "tipo": "Renda Fixa", "valor_investido": 1000.0})
        assert res.status_code == 201
        assert "id" in res.get_json()

    def test_criar_investimento_sem_nome(self, logado):
        res = logado.post("/api/investimentos", json={"nome": ""})
        assert res.status_code == 400

    def test_listar_investimentos(self, logado):
        logado.post("/api/investimentos", json={"nome": "Inv1"})
        logado.post("/api/investimentos", json={"nome": "Inv2"})
        res = logado.get("/api/investimentos")
        assert res.status_code == 200
        assert len(res.get_json()) == 2


class TestPaginacao:
    def test_paginacao_contatos(self, logado):
        for i in range(10):
            logado.post("/api/contatos", json={"nome": f"Contato {i}"})
        res = logado.get("/api/contatos?page=2&per_page=3")
        assert res.status_code == 200
        data = res.get_json()
        assert len(data["items"]) == 3
        assert data["total"] == 10
        assert data["page"] == 2
        assert data["per_page"] == 3

    def test_paginacao_veiculos(self, logado):
        for i in range(5):
            logado.post("/api/veiculos", data={"modelo": f"Carro {i}", "propriedade": "proprio"})
        res = logado.get("/api/veiculos?page=1&per_page=2")
        assert res.status_code == 200
        data = res.get_json()
        assert len(data["items"]) == 2
        assert data["total"] == 5

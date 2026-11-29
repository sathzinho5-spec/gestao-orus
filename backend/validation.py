# -*- coding: utf-8 -*-
"""Esquemas de validacao com Pydantic para o Gestor Orus."""
from pydantic import BaseModel, Field, validator
from typing import Optional

class LoginSchema(BaseModel):
    username: str = Field(..., min_length=1, max_length=50)
    senha: str = Field(..., min_length=1, max_length=128)

class RegistrarSchema(BaseModel):
    nome: str = Field(..., min_length=1, max_length=200)
    username: str = Field(..., min_length=1, max_length=50)
    senha: str = Field(..., min_length=6, max_length=128)

class NegocioSchema(BaseModel):
    nome: str = Field(..., min_length=1, max_length=200)
    tipo: str = Field(..., pattern="^(digital|fisico)$")
    segmento: Optional[str] = ""
    descricao: Optional[str] = ""
    plataforma: Optional[str] = ""
    endereco: Optional[str] = ""
    cidade: Optional[str] = ""
    cnpj: Optional[str] = ""
    email: Optional[str] = ""
    telefone: Optional[str] = ""
    data_inicio: Optional[str] = ""
    status: Optional[str] = "ativo"
    investimento_inicial: Optional[float] = 0.0
    logo: Optional[str] = ""
    meta_mensal: Optional[float] = 0.0

class TransacaoSchema(BaseModel):
    negocio_id: Optional[int] = None
    tipo: str = Field(..., pattern="^(receita|despesa)$")
    categoria: str = Field(..., min_length=1, max_length=100)
    descricao: Optional[str] = ""
    valor: float = Field(..., gt=0)
    data: str = Field(..., min_length=1, max_length=20)
    contato_id: Optional[int] = None
    recorrente: Optional[int] = 0

class FuncionarioSchema(BaseModel):
    nome: str = Field(..., min_length=1, max_length=200)
    foto: Optional[str] = ""
    data_nascimento: Optional[str] = ""
    funcao: Optional[str] = ""
    data_admissao: Optional[str] = ""
    salario: Optional[float] = 0.0

class VeiculoSchema(BaseModel):
    modelo: str = Field(..., min_length=1, max_length=200)
    tipo_veiculo: Optional[str] = ""
    placa: Optional[str] = ""
    ano: Optional[int] = None
    cor: Optional[str] = ""
    propriedade: str = Field(..., pattern="^(proprio|alugado)$")
    custo: Optional[float] = 0.0
    observacoes: Optional[str] = ""
    foto: Optional[str] = ""

class ContatoSchema(BaseModel):
    nome: str = Field(..., min_length=1, max_length=200)
    relacao: Optional[str] = ""
    empresa: Optional[str] = ""
    telefone: Optional[str] = ""
    email: Optional[str] = ""
    rede_social: Optional[str] = ""
    cidade: Optional[str] = ""
    observacoes: Optional[str] = ""
    foto: Optional[str] = ""

class InvestimentoSchema(BaseModel):
    nome: str = Field(..., min_length=1, max_length=200)
    tipo: Optional[str] = ""
    plataforma: Optional[str] = ""
    valor_investido: Optional[float] = 0.0
    valor_atual: Optional[float] = 0.0
    data_aplicacao: Optional[str] = ""
    status: Optional[str] = "ativo"
    observacoes: Optional[str] = ""
    negocio_id: Optional[int] = None

class ReuniaoSchema(BaseModel):
    titulo: str = Field(..., min_length=1, max_length=200)
    data: str = Field(..., min_length=1, max_length=20)
    hora: Optional[str] = ""
    com_quem: Optional[str] = ""
    local: Optional[str] = ""
    lembrete: Optional[str] = ""
    observacoes: Optional[str] = ""

class ConfiguracaoSchema(BaseModel):
    chave: str = Field(..., min_length=1, max_length=100)
    valor: Optional[str] = ""

def validar(schema_class, dados):
    """Valida dados contra um schema Pydantic. Retorna (dados_validados, erro)."""
    try:
        obj = schema_class(**dados)
        return obj.model_dump(), None
    except Exception as e:
        erros = []
        for err in e.errors():
            campo = ".".join(str(x) for x in err.get("loc", []))
            msg = err.get("msg", str(err))
            erros.append(f"{campo}: {msg}")
        return None, "; ".join(erros) if erros else str(e)

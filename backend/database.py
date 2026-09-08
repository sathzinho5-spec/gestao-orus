import sqlite3
import os
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "..", "data")
DB_PATH = os.path.join(DATA_DIR, "gestor.db")

def get_connection():
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def init_db():
    conn = get_connection()
    cur = conn.cursor()
    cur.executescript("""
    CREATE TABLE IF NOT EXISTS usuarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        username TEXT NOT NULL UNIQUE,
        senha_hash TEXT NOT NULL,
        criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS negocios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nome TEXT NOT NULL,
        tipo TEXT NOT NULL CHECK (tipo IN ('digital', 'fisico')),
        segmento TEXT DEFAULT '',
        descricao TEXT DEFAULT '',
        plataforma TEXT DEFAULT '',
        endereco TEXT DEFAULT '',
        cidade TEXT DEFAULT '',
        cnpj TEXT DEFAULT '',
        email TEXT DEFAULT '',
        telefone TEXT DEFAULT '',
        data_inicio TEXT DEFAULT '',
        status TEXT DEFAULT 'ativo',
        investimento_inicial REAL DEFAULT 0,
        logo TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transacoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        negocio_id INTEGER,
        tipo TEXT NOT NULL CHECK (tipo IN ('receita', 'despesa')),
        categoria TEXT NOT NULL,
        descricao TEXT DEFAULT '',
        valor REAL NOT NULL,
        data TEXT NOT NULL,
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        FOREIGN KEY (negocio_id) REFERENCES negocios (id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS funcionarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nome TEXT NOT NULL,
        foto TEXT DEFAULT '',
        data_nascimento TEXT DEFAULT '',
        funcao TEXT DEFAULT '',
        data_admissao TEXT DEFAULT '',
        salario REAL DEFAULT 0,
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pontos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        funcionario_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        data TEXT NOT NULL,
        hora_entrada TEXT,
        hora_saida TEXT,
        criado_em TEXT NOT NULL,
        FOREIGN KEY (funcionario_id) REFERENCES funcionarios (id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS veiculos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        modelo TEXT NOT NULL,
        tipo_veiculo TEXT DEFAULT '',
        placa TEXT DEFAULT '',
        ano INTEGER,
        cor TEXT DEFAULT '',
        propriedade TEXT NOT NULL CHECK (propriedade IN ('proprio', 'alugado')),
        custo REAL DEFAULT 0,
        observacoes TEXT DEFAULT '',
        foto TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reunioes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        titulo TEXT NOT NULL,
        data TEXT NOT NULL,
        hora TEXT DEFAULT '',
        com_quem TEXT DEFAULT '',
        local TEXT DEFAULT '',
        lembrete TEXT DEFAULT '',
        observacoes TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS investimentos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nome TEXT NOT NULL,
        tipo TEXT DEFAULT '',
        plataforma TEXT DEFAULT '',
        valor_investido REAL DEFAULT 0,
        valor_atual REAL DEFAULT 0,
        data_aplicacao TEXT DEFAULT '',
        status TEXT DEFAULT 'ativo',
        observacoes TEXT DEFAULT '',
        negocio_id INTEGER,
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        FOREIGN KEY (negocio_id) REFERENCES negocios (id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS contatos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nome TEXT NOT NULL,
        relacao TEXT DEFAULT '',
        empresa TEXT DEFAULT '',
        telefone TEXT DEFAULT '',
        email TEXT DEFAULT '',
        rede_social TEXT DEFAULT '',
        cidade TEXT DEFAULT '',
        observacoes TEXT DEFAULT '',
        foto TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vinculos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        entidade_a_tipo TEXT NOT NULL,
        entidade_a_id INTEGER NOT NULL,
        entidade_b_tipo TEXT NOT NULL,
        entidade_b_id INTEGER NOT NULL,
        relacao TEXT DEFAULT '',
        valor REAL DEFAULT 0,
        observacoes TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        acao TEXT NOT NULL,
        entidade TEXT DEFAULT '',
        nome TEXT DEFAULT '',
        detalhes TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS anexos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        negocio_id INTEGER NOT NULL,
        nome_arquivo TEXT NOT NULL,
        caminho TEXT NOT NULL,
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        FOREIGN KEY (negocio_id) REFERENCES negocios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS nichos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nome TEXT NOT NULL,
        cor TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS estrategias (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nicho_id INTEGER,
        titulo TEXT NOT NULL,
        tipo TEXT DEFAULT '',
        etapa TEXT DEFAULT 'planejamento',
        conteudo TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        FOREIGN KEY (nicho_id) REFERENCES nichos (id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS configuracoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        chave TEXT NOT NULL,
        valor TEXT DEFAULT '',
        atualizado_em TEXT NOT NULL,
        UNIQUE (user_id, chave),
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cripto_ativos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        moeda TEXT NOT NULL,
        quantidade REAL DEFAULT 0,
        preco_medio REAL DEFAULT 0,
        preco_atual REAL DEFAULT 0,
        corretora TEXT DEFAULT '',
        observacoes TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rigs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nome TEXT NOT NULL,
        moeda TEXT DEFAULT '',
        hashrate REAL DEFAULT 0,
        hashrate_unidade TEXT DEFAULT '',
        potencia_w REAL DEFAULT 0,
        tarifa_kwh REAL DEFAULT 0,
        producao_dia REAL DEFAULT 0,
        preco_moeda REAL DEFAULT 0,
        observacoes TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS canais (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        nome TEXT NOT NULL,
        plataforma TEXT DEFAULT '',
        formato TEXT DEFAULT '',
        inscritos INTEGER DEFAULT 0,
        rpm REAL DEFAULT 0,
        receita_mensal REAL DEFAULT 0,
        link TEXT DEFAULT '',
        observacoes TEXT DEFAULT '',
        criado_em TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES usuarios (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS metricas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        data TEXT NOT NULL,
        receitas_mes REAL DEFAULT 0,
        despesas_mes REAL DEFAULT 0,
        negocios INTEGER DEFAULT 0,
        contatos INTEGER DEFAULT 0,
        vinculos INTEGER DEFAULT 0,
        contratos_valor REAL DEFAULT 0,
        criado_em TEXT NOT NULL,
        UNIQUE (user_id, data)
    );

    CREATE INDEX IF NOT EXISTS idx_reunioes_user ON reunioes (user_id, data);

    CREATE INDEX IF NOT EXISTS idx_negocios_user ON negocios (user_id);
    CREATE INDEX IF NOT EXISTS idx_transacoes_user ON transacoes (user_id);
    CREATE INDEX IF NOT EXISTS idx_funcionarios_user ON funcionarios (user_id);
    CREATE INDEX IF NOT EXISTS idx_pontos_funcionario ON pontos (funcionario_id, data);
    CREATE INDEX IF NOT EXISTS idx_veiculos_user ON veiculos (user_id);
    CREATE INDEX IF NOT EXISTS idx_investimentos_user ON investimentos (user_id);
    CREATE INDEX IF NOT EXISTS idx_contatos_user ON contatos (user_id);
    CREATE INDEX IF NOT EXISTS idx_logs_user ON logs (user_id, id);
    CREATE INDEX IF NOT EXISTS idx_nichos_user ON nichos (user_id);
    CREATE INDEX IF NOT EXISTS idx_estrategias_user ON estrategias (user_id, nicho_id);
    CREATE INDEX IF NOT EXISTS idx_config_user ON configuracoes (user_id, chave);
    CREATE INDEX IF NOT EXISTS idx_cripto_user ON cripto_ativos (user_id);
    CREATE INDEX IF NOT EXISTS idx_rigs_user ON rigs (user_id);
    CREATE INDEX IF NOT EXISTS idx_canais_user ON canais (user_id);
    """)

    cols_cri = [r[1] for r in cur.execute("PRAGMA table_info(cripto_ativos)").fetchall()]
    if "negocio_id" not in cols_cri:
        cur.execute("ALTER TABLE cripto_ativos ADD COLUMN negocio_id INTEGER")
    cols_rig = [r[1] for r in cur.execute("PRAGMA table_info(rigs)").fetchall()]
    if "negocio_id" not in cols_rig:
        cur.execute("ALTER TABLE rigs ADD COLUMN negocio_id INTEGER")
    cols_can = [r[1] for r in cur.execute("PRAGMA table_info(canais)").fetchall()]
    if "negocio_id" not in cols_can:
        cur.execute("ALTER TABLE canais ADD COLUMN negocio_id INTEGER")

    cols = [r[1] for r in cur.execute("PRAGMA table_info(funcionarios)").fetchall()]
    if "salario" not in cols:
        cur.execute("ALTER TABLE funcionarios ADD COLUMN salario REAL DEFAULT 0")

    cols_neg = [r[1] for r in cur.execute("PRAGMA table_info(negocios)").fetchall()]
    for col in ("cnpj", "email", "telefone", "data_inicio"):
        if col not in cols_neg:
            cur.execute("ALTER TABLE negocios ADD COLUMN {} TEXT DEFAULT ''".format(col))
    if "status" not in cols_neg:
        cur.execute("ALTER TABLE negocios ADD COLUMN status TEXT DEFAULT 'ativo'")
    cur.execute("UPDATE negocios SET status = 'ativo' WHERE status = '' OR status IS NULL")
    if "logo" not in cols_neg:
        cur.execute("ALTER TABLE negocios ADD COLUMN logo TEXT DEFAULT ''")
    if "meta_mensal" not in cols_neg:
        cur.execute("ALTER TABLE negocios ADD COLUMN meta_mensal REAL DEFAULT 0")

    cols_con = [r[1] for r in cur.execute("PRAGMA table_info(contatos)").fetchall()]
    if "foto" not in cols_con:
        cur.execute("ALTER TABLE contatos ADD COLUMN foto TEXT DEFAULT ''")

    cols_tra = [r[1] for r in cur.execute("PRAGMA table_info(transacoes)").fetchall()]
    if "contato_id" not in cols_tra:
        cur.execute("ALTER TABLE transacoes ADD COLUMN contato_id INTEGER")
    if "recorrente" not in cols_tra:
        cur.execute("ALTER TABLE transacoes ADD COLUMN recorrente INTEGER DEFAULT 0")

    cols_vei = [r[1] for r in cur.execute("PRAGMA table_info(veiculos)").fetchall()]
    if "foto" not in cols_vei:
        cur.execute("ALTER TABLE veiculos ADD COLUMN foto TEXT DEFAULT ''")

    cols_inv = [r[1] for r in cur.execute("PRAGMA table_info(investimentos)").fetchall()]
    if "negocio_id" not in cols_inv:
        cur.execute("ALTER TABLE investimentos ADD COLUMN negocio_id INTEGER")

    conn.commit()
    conn.close()

def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")
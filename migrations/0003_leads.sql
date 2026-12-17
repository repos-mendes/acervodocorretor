-- Leads por campanha.
--
-- O administrador cria campanhas, sobe uma planilha de leads para cada
-- corretor dentro de cada campanha, e o corretor atualiza o status de cada
-- lead conforme a negociação anda.
--
--   lead_campaigns  1 ──< leads >── 1  profiles (o corretor dono do lead)
--                          │
--                          └── 0..1  lead_statuses
--
-- Quem vê o quê fica em src/lib/db/access.ts: o corretor só enxerga os
-- PRÓPRIOS leads, só de campanhas ativas, e só pode mudar o status deles.

-- Status da negociação. A lista é do administrador: ele cria, renomeia,
-- reordena e apaga. `color` é o nome de uma cor da paleta do app (ver
-- src/lib/leads.ts), não um código livre.
CREATE TABLE IF NOT EXISTS lead_statuses (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  color      TEXT NOT NULL DEFAULT 'slate',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS lead_campaigns (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  -- Campanha desativada some da tela do corretor, mas os leads continuam
  -- guardados: reativar traz tudo de volta como estava.
  is_active   INTEGER NOT NULL DEFAULT 1,
  created_by  TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id          TEXT PRIMARY KEY,
  -- Apagar a campanha apaga os leads dela (a tela avisa quantos antes).
  campaign_id TEXT NOT NULL REFERENCES lead_campaigns(id) ON DELETE CASCADE,
  -- O corretor a quem o lead foi entregue. Se o cadastro do corretor for
  -- apagado, os leads dele vão junto — desativar o corretor NÃO apaga nada.
  broker_id   TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  phone       TEXT,
  email       TEXT,
  -- NULL = "Novo": o lead chegou e ninguém mexeu ainda. Apagar um status
  -- devolve os leads que estavam nele para "Novo", em vez de apagá-los.
  status_id   TEXT REFERENCES lead_statuses(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- A consulta mais comum: "os leads do corretor X na campanha Y".
CREATE INDEX IF NOT EXISTS idx_leads_campaign_broker ON leads(campaign_id, broker_id);
CREATE INDEX IF NOT EXISTS idx_leads_broker ON leads(broker_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status_id);

-- Os status iniciais, na ordem do funil. Re-executável, como o 0002_seed.
INSERT OR IGNORE INTO lead_statuses (id, name, color, sort_order) VALUES
  ('st-contato-feito',      'Contato feito',               'blue',    1),
  ('st-sem-perfil',         'Sem perfil de financiamento', 'rose',    2),
  ('st-pre-cadastro',       'Pré cadastro',                'violet',  3),
  ('st-aguardando-docs',    'Aguardando Documentação',     'amber',   4),
  ('st-em-negociacao',      'Em negociação',               'emerald', 5);

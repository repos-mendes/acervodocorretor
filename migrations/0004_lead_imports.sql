-- Histórico de importações de planilhas de leads.
--
-- Cada vez que o admin sobe uma planilha numa campanha, fica um registro:
-- quando, por quem, para qual corretor, o nome do arquivo e quantos leads
-- entraram. Cada lead guarda de qual importação veio (leads.import_id), e é
-- isso que permite "desfazer" uma planilha subida por engano.
--
-- Só o admin enxerga esta tabela (não há regra para o corretor em access.ts).

CREATE TABLE IF NOT EXISTS lead_imports (
  id               TEXT PRIMARY KEY,
  -- Apagar a campanha apaga o histórico dela, junto com os leads.
  campaign_id      TEXT NOT NULL REFERENCES lead_campaigns(id) ON DELETE CASCADE,
  -- Se o cadastro do corretor for apagado, o registro continua, com o nome
  -- guardado em broker_name.
  broker_id        TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  broker_name      TEXT,
  file_name        TEXT,
  -- Leads válidos que vieram na planilha (o que a tela mandou).
  total_rows       INTEGER NOT NULL DEFAULT 0,
  -- Desses, quantos entraram e quantos já estavam com o corretor.
  inserted         INTEGER NOT NULL DEFAULT 0,
  skipped_existing INTEGER NOT NULL DEFAULT 0,
  -- Linhas da planilha ignoradas na leitura (sem telefone nem e-mail, repetidas).
  ignored_rows     INTEGER NOT NULL DEFAULT 0,
  created_by       TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  -- Preenchido quando o admin desfaz a importação (os leads dela são apagados).
  undone_at        TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_lead_imports_campaign ON lead_imports(campaign_id, created_at);

-- Leads importados antes deste histórico existir ficam com NULL.
ALTER TABLE leads ADD COLUMN import_id TEXT REFERENCES lead_imports(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_leads_import ON leads(import_id);

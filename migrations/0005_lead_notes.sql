-- Nota curta do corretor sobre o lead ("ligar depois das 18h", "quer 2
-- quartos"...). Texto livre, opcional, com teto de 500 caracteres para não
-- virar um prontuário. O corretor só pode alterar status_id e notes (ver
-- src/lib/db/access.ts); o admin lê e pode editar tudo.
ALTER TABLE leads ADD COLUMN notes TEXT CHECK (notes IS NULL OR length(notes) <= 500);

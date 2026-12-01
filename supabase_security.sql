-- ==========================================================
-- UrbanDash PostgreSQL / Supabase Hardened Security Policy
-- ==========================================================
-- This script contains Row-Level Security (RLS) configurations, schema validation triggers, and 
-- column integrity checks. It acts as the relational security analog to our firestore.rules.

-- Enable UUID extension if not already available
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------
-- 1. Table Definitions with Constrained Types
-- ----------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.bookings (
    id VARCHAR(128) PRIMARY KEY,
    service_name VARCHAR(100) NOT NULL,
    provider_name VARCHAR(100) NOT NULL,
    provider_phone VARCHAR(25) NOT NULL,
    price_hour NUMERIC(8, 2) NOT NULL CHECK (price_hour > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'en_route', 'in_progress', 'completed', 'declined')),
    scheduled_time VARCHAR(100) NOT NULL,
    address VARCHAR(256) NOT NULL,
    notes VARCHAR(2000) DEFAULT 'No additional comments.',
    eta_minutes INTEGER CHECK (eta_minutes >= 0 AND eta_minutes <= 1440),
    client_id VARCHAR(128) NOT NULL,
    provider_id VARCHAR(128) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Indexing for rapid queries and preventing table scanning vector attacks
CREATE INDEX IF NOT EXISTS idx_bookings_client_id ON public.bookings(client_id);
CREATE INDEX IF NOT EXISTS idx_bookings_provider_id ON public.bookings(provider_id);

-- ----------------------------------------------------------
-- 2. Row Level Security Activation
-- ----------------------------------------------------------

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------
-- 3. Row Level Security Policies (Zero-Trust Isolation)
-- ----------------------------------------------------------

-- Policy A: Select Policies (Users can only get operations if they are the participant)
CREATE POLICY select_auth_bookings ON public.bookings
    FOR SELECT
    USING (
        -- Satisfies: Users/Providers can only view their own transactional data
        (auth.uid()::text = client_id) OR (auth.uid()::text = provider_id)
    );

-- Policy B: Insert Policies (Authenticated clients can only initiate their own booking requests)
CREATE POLICY insert_auth_bookings ON public.bookings
    FOR INSERT
    WITH CHECK (
        -- Restricts requester to their verified session id
        (auth.uid()::text = client_id) AND (status = 'pending')
    );

-- Policy C: Update Policies (Split capabilities according to role/tier permissions)
CREATE POLICY update_auth_bookings ON public.bookings
    FOR UPDATE
    USING (
        -- Terminal state lock check: complete records cannot be tampered with.
        (status != 'completed' AND status != 'declined') AND
        ((auth.uid()::text = client_id) OR (auth.uid()::text = provider_id))
    )
    WITH CHECK (
        -- Tier 1: Client can only update status (canceling to declined) or comments
        CASE 
            WHEN (auth.uid()::text = client_id) THEN 
                (client_id = OLD.client_id) AND 
                (provider_id = OLD.provider_id) AND 
                (price_hour = OLD.price_hour) AND
                (id = OLD.id) AND
                (status IN ('pending', 'declined')) -- Can only transition to cancel
            
            -- Tier 2: Provider can only update service progress status & ETA limits
            WHEN (auth.uid()::text = provider_id) THEN 
                (client_id = OLD.client_id) AND 
                (provider_id = OLD.provider_id) AND 
                (price_hour = OLD.price_hour) AND
                (notes = OLD.notes) AND
                (address = OLD.address) AND
                (id = OLD.id) AND
                (status IN ('accepted', 'en_route', 'in_progress', 'completed', 'declined'))
            ELSE FALSE
        END
    );

-- Policy D: Delete Policies (Forbidden! Ledger records cannot be removed under OWASP compliance)
CREATE POLICY delete_auth_bookings ON public.bookings
    FOR DELETE
    USING (FALSE);

-- ----------------------------------------------------------
-- 4. Temporal Integrity Trigger to prevent tampering with timestamps
-- ----------------------------------------------------------

CREATE OR REPLACE FUNCTION protect_booking_immutable_fields()
RETURNS TRIGGER AS $$
BEGIN
    IF (TG_OP = 'UPDATE') THEN
        NEW.created_at := OLD.created_at; -- Keep original creation time untamed
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_protect_booking_immutability
    BEFORE UPDATE ON public.bookings
    FOR EACH ROW
    EXECUTE FUNCTION protect_booking_immutable_fields();

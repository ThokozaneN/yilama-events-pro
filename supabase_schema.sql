
-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. TABLES
-- Profiles to track roles (attendee, organizer)
CREATE TABLE profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  full_name TEXT,
  email TEXT UNIQUE,
  role TEXT DEFAULT 'attendee' CHECK (role IN ('attendee', 'organizer', 'scanner')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Events table
CREATE TABLE events (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  date DATE NOT NULL,
  time TIME DEFAULT '19:00',
  location TEXT NOT NULL,
  category TEXT DEFAULT 'music',
  description TEXT,
  image_url TEXT,
  price NUMERIC DEFAULT 0,
  ticket_types JSONB, -- Stores tiers like [{label: 'VIP', price: 500, capacity: 50}]
  organizer_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tickets table
CREATE TABLE tickets (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  public_id TEXT UNIQUE NOT NULL, -- The 6-character scan ID
  event_id BIGINT REFERENCES events(id) ON DELETE CASCADE,
  buyer_id UUID REFERENCES auth.users(id),
  attendee_name TEXT NOT NULL,
  attendee_email TEXT NOT NULL,
  status TEXT DEFAULT 'valid' CHECK (status IN ('valid', 'used', 'transferred', 'cancelled')),
  tier_label TEXT NOT NULL,
  price_paid NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  used_at TIMESTAMPTZ,
  device_id_used TEXT -- Track which device scanned it
);

-- 3. HELPER FUNCTIONS
-- Generate a unique 6-character alphanumeric string for public_id
CREATE OR REPLACE FUNCTION generate_unique_public_id()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- Removed confusing chars like 0, O, 1, I
  result TEXT := '';
  i INTEGER := 0;
BEGIN
  LOOP
    result := '';
    FOR i IN 1..6 LOOP
      result := result || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM tickets WHERE public_id = result);
  END LOOP;
  RETURN result;
END;
$$ LANGUAGE plpgsql;

-- 4. RPC FUNCTIONS (Atomic operations)
-- Redeem Ticket
CREATE OR REPLACE FUNCTION redeem_ticket(p_public_id TEXT, p_device_id TEXT)
RETURNS JSON AS $$
DECLARE
  v_ticket_record RECORD;
BEGIN
  SELECT * INTO v_ticket_record FROM tickets WHERE public_id = p_public_id;
  
  IF NOT FOUND THEN
    RETURN json_build_object('status', 'invalid', 'message', 'Ticket not found');
  END IF;

  IF v_ticket_record.status = 'used' THEN
    RETURN json_build_object('status', 'used', 'message', 'Ticket already redeemed', 'used_at', v_ticket_record.used_at);
  END IF;

  IF v_ticket_record.status = 'transferred' THEN
    RETURN json_build_object('status', 'invalid', 'message', 'This ticket was transferred and is no longer valid');
  END IF;

  UPDATE tickets 
  SET status = 'used', used_at = NOW(), device_id_used = p_device_id
  WHERE id = v_ticket_record.id;

  RETURN json_build_object('status', 'approved', 'attendee_name', v_ticket_record.attendee_name);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Transfer Ticket
CREATE OR REPLACE FUNCTION transfer_ticket(p_public_id TEXT, p_to_email TEXT, p_to_name TEXT)
RETURNS JSON AS $$
DECLARE
  v_old_ticket RECORD;
  v_new_public_id TEXT;
BEGIN
  -- 1. Find the existing ticket owned by the caller
  SELECT * INTO v_old_ticket FROM tickets 
  WHERE public_id = p_public_id 
  AND buyer_id = auth.uid()
  AND status = 'valid';

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'message', 'Ticket not found or already transferred/used');
  END IF;

  -- 2. Mark old ticket as transferred
  UPDATE tickets SET status = 'transferred' WHERE id = v_old_ticket.id;

  -- 3. Create new ticket for recipient
  v_new_public_id := generate_unique_public_id();
  
  INSERT INTO tickets (public_id, event_id, buyer_id, attendee_name, attendee_email, status, tier_label, price_paid)
  VALUES (v_new_public_id, v_old_ticket.event_id, NULL, p_to_name, p_to_email, 'valid', v_old_ticket.tier_label, v_old_ticket.price_paid);

  RETURN json_build_object('success', true, 'new_public_id', v_new_public_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. TRIGGERS
-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (new.id, new.raw_user_meta_data->>'full_name', new.email, COALESCE(new.raw_user_meta_data->>'role', 'attendee'));
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Auto-generate public_id on ticket creation
CREATE OR REPLACE FUNCTION public.set_ticket_public_id()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.public_id IS NULL THEN
    NEW.public_id := generate_unique_public_id();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER on_ticket_created
  BEFORE INSERT ON tickets
  FOR EACH ROW EXECUTE PROCEDURE public.set_ticket_public_id();

-- 6. RLS POLICIES
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can read their own profile
CREATE POLICY "Users can view own profile" ON profiles FOR SELECT USING (auth.uid() = id);

-- Events: Everyone can view events
CREATE POLICY "Events are viewable by everyone" ON events FOR SELECT USING (true);
CREATE POLICY "Organizers can insert events" ON events FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'organizer')
);
CREATE POLICY "Organizers can update own events" ON events FOR UPDATE USING (organizer_id = auth.uid());

-- Tickets:
CREATE POLICY "Users can view own tickets" ON tickets FOR SELECT USING (
  buyer_id = auth.uid() OR attendee_email = (SELECT email FROM profiles WHERE id = auth.uid())
);
CREATE POLICY "Organizers can view tickets for their events" ON tickets FOR SELECT USING (
  EXISTS (SELECT 1 FROM events WHERE events.id = tickets.event_id AND events.organizer_id = auth.uid())
);
CREATE POLICY "Users can insert tickets" ON tickets FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

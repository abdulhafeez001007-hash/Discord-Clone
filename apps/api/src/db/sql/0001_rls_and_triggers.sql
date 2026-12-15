-- 0001_rls_and_triggers.sql
-- Idempotent Supabase Auth sync triggers, updated_at triggers, and Row Level Security policies.

-- 1. Link profiles.id -> auth.users.id with ON DELETE CASCADE
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_id_auth_users_fk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_id_auth_users_fk
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END
$$;

-- 2. Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'friendships',
    'servers',
    'roles',
    'channel_categories',
    'channels',
    'direct_conversations',
    'messages'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

-- 3. Auto-provision public.profiles when a user signs up in auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_username text;
  final_username text;
  display_name_val text;
BEGIN
  base_username := lower(
    regexp_replace(
      coalesce(
        NEW.raw_user_meta_data ->> 'username',
        split_part(coalesce(NEW.email, 'user'), '@', 1)
      ),
      '[^a-z0-9_.-]',
      '',
      'g'
    )
  );

  IF length(base_username) < 3 THEN
    base_username := 'user_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
  END IF;

  final_username := left(base_username, 24);
  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = final_username AND id <> NEW.id) THEN
    final_username := left(base_username, 20) || '_' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;

  display_name_val := coalesce(
    nullif(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    final_username
  );

  INSERT INTO public.profiles (id, username, display_name, email, avatar_url)
  VALUES (
    NEW.id,
    final_username,
    display_name_val,
    coalesce(NEW.email, ''),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. RLS Helper functions (SECURITY DEFINER avoids recursive RLS evaluation)
CREATE OR REPLACE FUNCTION public.is_server_member(target_server_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.server_members
    WHERE server_id = target_server_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(target_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.direct_conversation_members
    WHERE conversation_id = target_conversation_id AND user_id = auth.uid()
  );
$$;

-- 5. Enable Row Level Security on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.server_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.server_member_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.server_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_read_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_participants ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies (drop & recreate for idempotency)

-- profiles: authenticated users can view profiles; users can update only their own
DROP POLICY IF EXISTS profiles_select_auth ON public.profiles;
CREATE POLICY profiles_select_auth ON public.profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- friendships: participants only
DROP POLICY IF EXISTS friendships_select_participant ON public.friendships;
CREATE POLICY friendships_select_participant ON public.friendships
  FOR SELECT TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS friendships_insert_requester ON public.friendships;
CREATE POLICY friendships_insert_requester ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requester_id);

DROP POLICY IF EXISTS friendships_update_participant ON public.friendships;
CREATE POLICY friendships_update_participant ON public.friendships
  FOR UPDATE TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS friendships_delete_participant ON public.friendships;
CREATE POLICY friendships_delete_participant ON public.friendships
  FOR DELETE TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

-- notifications: recipient only
DROP POLICY IF EXISTS notifications_select_self ON public.notifications;
CREATE POLICY notifications_select_self ON public.notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS notifications_update_self ON public.notifications;
CREATE POLICY notifications_update_self ON public.notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);

-- servers: public or member
DROP POLICY IF EXISTS servers_select_member_or_public ON public.servers;
CREATE POLICY servers_select_member_or_public ON public.servers
  FOR SELECT TO authenticated
  USING (is_public = true OR public.is_server_member(id) OR owner_id = auth.uid());

DROP POLICY IF EXISTS servers_insert_owner ON public.servers;
CREATE POLICY servers_insert_owner ON public.servers
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS servers_update_owner ON public.servers;
CREATE POLICY servers_update_owner ON public.servers
  FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS servers_delete_owner ON public.servers;
CREATE POLICY servers_delete_owner ON public.servers
  FOR DELETE TO authenticated
  USING (auth.uid() = owner_id);

-- roles, server_members, server_member_roles, channel_categories, channels, overrides, invites
DROP POLICY IF EXISTS roles_select_member ON public.roles;
CREATE POLICY roles_select_member ON public.roles
  FOR SELECT TO authenticated USING (public.is_server_member(server_id));

DROP POLICY IF EXISTS server_members_select_member ON public.server_members;
CREATE POLICY server_members_select_member ON public.server_members
  FOR SELECT TO authenticated USING (public.is_server_member(server_id));

DROP POLICY IF EXISTS server_member_roles_select_member ON public.server_member_roles;
CREATE POLICY server_member_roles_select_member ON public.server_member_roles
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.server_members sm
      WHERE sm.id = member_id AND public.is_server_member(sm.server_id)
    )
  );

DROP POLICY IF EXISTS server_bans_select_owner ON public.server_bans;
CREATE POLICY server_bans_select_owner ON public.server_bans
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.servers s
      WHERE s.id = server_id AND s.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS channel_categories_select_member ON public.channel_categories;
CREATE POLICY channel_categories_select_member ON public.channel_categories
  FOR SELECT TO authenticated USING (public.is_server_member(server_id));

DROP POLICY IF EXISTS channels_select_member ON public.channels;
CREATE POLICY channels_select_member ON public.channels
  FOR SELECT TO authenticated USING (public.is_server_member(server_id));

DROP POLICY IF EXISTS channel_overrides_select_member ON public.channel_permission_overrides;
CREATE POLICY channel_overrides_select_member ON public.channel_permission_overrides
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.channels c
      WHERE c.id = channel_id AND public.is_server_member(c.server_id)
    )
  );

DROP POLICY IF EXISTS invites_select_auth ON public.invites;
CREATE POLICY invites_select_auth ON public.invites
  FOR SELECT TO authenticated USING (public.is_server_member(server_id));

DROP POLICY IF EXISTS channel_read_states_self ON public.channel_read_states;
CREATE POLICY channel_read_states_self ON public.channel_read_states
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- direct conversations & members
DROP POLICY IF EXISTS direct_conversations_select_member ON public.direct_conversations;
CREATE POLICY direct_conversations_select_member ON public.direct_conversations
  FOR SELECT TO authenticated USING (public.is_conversation_member(id));

DROP POLICY IF EXISTS direct_conv_members_select_member ON public.direct_conversation_members;
CREATE POLICY direct_conv_members_select_member ON public.direct_conversation_members
  FOR SELECT TO authenticated USING (public.is_conversation_member(conversation_id));

-- messages, attachments, reactions
DROP POLICY IF EXISTS messages_select_member ON public.messages;
CREATE POLICY messages_select_member ON public.messages
  FOR SELECT TO authenticated
  USING (
    (
      channel_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.channels c
        WHERE c.id = channel_id AND public.is_server_member(c.server_id)
      )
    )
    OR
    (
      conversation_id IS NOT NULL AND public.is_conversation_member(conversation_id)
    )
  );

DROP POLICY IF EXISTS message_attachments_select_member ON public.message_attachments;
CREATE POLICY message_attachments_select_member ON public.message_attachments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND (
        (m.channel_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.channels c WHERE c.id = m.channel_id AND public.is_server_member(c.server_id)
        ))
        OR
        (m.conversation_id IS NOT NULL AND public.is_conversation_member(m.conversation_id))
      )
    )
  );

DROP POLICY IF EXISTS reactions_select_member ON public.reactions;
CREATE POLICY reactions_select_member ON public.reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND (
        (m.channel_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.channels c WHERE c.id = m.channel_id AND public.is_server_member(c.server_id)
        ))
        OR
        (m.conversation_id IS NOT NULL AND public.is_conversation_member(m.conversation_id))
      )
    )
  );

-- voice sessions & participants
DROP POLICY IF EXISTS voice_sessions_select_member ON public.voice_sessions;
CREATE POLICY voice_sessions_select_member ON public.voice_sessions
  FOR SELECT TO authenticated
  USING (
    (
      channel_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.channels c
        WHERE c.id = channel_id AND public.is_server_member(c.server_id)
      )
    )
    OR
    (
      conversation_id IS NOT NULL AND public.is_conversation_member(conversation_id)
    )
  );

DROP POLICY IF EXISTS voice_participants_select_member ON public.voice_participants;
CREATE POLICY voice_participants_select_member ON public.voice_participants
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.voice_sessions vs
      WHERE vs.id = session_id AND (
        (vs.channel_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.channels c WHERE c.id = vs.channel_id AND public.is_server_member(c.server_id)
        ))
        OR
        (vs.conversation_id IS NOT NULL AND public.is_conversation_member(vs.conversation_id))
      )
    )
  );

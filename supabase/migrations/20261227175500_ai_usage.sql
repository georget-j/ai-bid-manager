-- What the AI costs each day, so that no firm, guest or fault can run up a bill.
-- Additive, safe to run twice. The limits themselves are in lib/ai-usage.ts.

create table if not exists ai_usage (
  -- "org:<id>" for one firm or guest, or a total: "guests", "system" or "site".
  who                text not null,
  -- The day in the UK.
  day                date not null,
  -- Millionths of a US dollar, which is what OpenAI charges in.
  micros             bigint not null default 0,
  calls              integer not null default 0,
  input_tokens       bigint not null default 0,
  -- The part of the input OpenAI had kept, which costs a tenth as much.
  cached_tokens      bigint not null default 0,
  cache_write_tokens bigint not null default 0,
  output_tokens      bigint not null default 0,
  primary key (who, day)
);

create index if not exists ai_usage_day_idx on ai_usage (day);

-- Only the service role reads it, so there is no policy.
alter table ai_usage enable row level security;

-- Sets aside the likely cost of one AI call against every limit it counts towards.
-- Returns null when it may go ahead. Otherwise it sets nothing aside and returns the
-- limit that was reached, such as "site:day" or "org:<id>:month". Setting it aside
-- first means a burst of calls at once can't slip past a limit together.
create or replace function take_ai_allowance(
  p_who          text[],
  p_day_limits   bigint[],
  p_month_limits bigint[],
  p_micros       bigint
) returns text
language plpgsql
set search_path = public
as $$
declare
  v_day   date := (now() at time zone 'Europe/London')::date;
  v_spent bigint;
begin
  for i in 1 .. cardinality(p_who) loop
    insert into ai_usage as u (who, day, micros)
    values (p_who[i], v_day, p_micros)
    on conflict (who, day) do update set micros = u.micros + excluded.micros
    returning micros into v_spent;

    if v_spent > p_day_limits[i] then
      raise exception using errcode = 'AI001', message = p_who[i] || ':day';
    end if;

    select sum(micros) into v_spent
      from ai_usage
     where who = p_who[i]
       and day between date_trunc('month', v_day)::date and v_day;

    if v_spent > p_month_limits[i] then
      raise exception using errcode = 'AI001', message = p_who[i] || ':month';
    end if;
  end loop;
  return null;
exception
  -- Undoes everything set aside above.
  when sqlstate 'AI001' then
    return sqlerrm;
end;
$$;

-- Once the call is over, swaps what was set aside for what it really cost.
create or replace function settle_ai_usage(
  p_who                text[],
  p_micros_change      bigint,
  p_calls              integer,
  p_input_tokens       bigint,
  p_cached_tokens      bigint,
  p_cache_write_tokens bigint,
  p_output_tokens      bigint
) returns void
language plpgsql
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'Europe/London')::date;
begin
  -- In the order given, as above, so two calls never wait for each other.
  for i in 1 .. cardinality(p_who) loop
    insert into ai_usage as u (
      who, day, micros, calls, input_tokens, cached_tokens,
      cache_write_tokens, output_tokens
    )
    values (
      p_who[i], v_day, greatest(p_micros_change, 0), p_calls, p_input_tokens,
      p_cached_tokens, p_cache_write_tokens, p_output_tokens
    )
    on conflict (who, day) do update set
      micros             = greatest(u.micros + p_micros_change, 0),
      calls              = u.calls + excluded.calls,
      input_tokens       = u.input_tokens + excluded.input_tokens,
      cached_tokens      = u.cached_tokens + excluded.cached_tokens,
      cache_write_tokens = u.cache_write_tokens + excluded.cache_write_tokens,
      output_tokens      = u.output_tokens + excluded.output_tokens;
  end loop;
end;
$$;

-- This month's totals and the firms that cost most, for the admin page.
create or replace function ai_usage_this_month()
returns table (
  who           text,
  micros        bigint,
  micros_today  bigint,
  calls         bigint,
  input_tokens  bigint,
  cached_tokens bigint
)
language sql
stable
set search_path = public
as $$
  with t as (select (now() at time zone 'Europe/London')::date as today)
  select u.who,
         sum(u.micros)::bigint,
         coalesce(sum(u.micros) filter (where u.day = t.today), 0)::bigint,
         sum(u.calls)::bigint,
         sum(u.input_tokens)::bigint,
         sum(u.cached_tokens)::bigint
    from ai_usage u, t
   where u.day between date_trunc('month', t.today)::date and t.today
   group by u.who
   order by (u.who not like 'org:%') desc, 2 desc
   limit 13;
$$;

-- Supabase lets anyone call a new function unless told otherwise. A stranger could
-- use up a firm's allowance, or give themselves more.
revoke all on function take_ai_allowance(text[], bigint[], bigint[], bigint)
  from public, anon, authenticated;
revoke all on function settle_ai_usage(text[], bigint, integer, bigint, bigint, bigint, bigint)
  from public, anon, authenticated;
revoke all on function ai_usage_this_month() from public, anon, authenticated;
grant execute on function take_ai_allowance(text[], bigint[], bigint[], bigint)
  to service_role;
grant execute on function settle_ai_usage(text[], bigint, integer, bigint, bigint, bigint, bigint)
  to service_role;
grant execute on function ai_usage_this_month() to service_role;

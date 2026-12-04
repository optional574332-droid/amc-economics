-- Teacher Day Summary RPCs.
-- Lists only sessions for the requested date that still contain at least one
-- Present or Late record. PIN creation/closure alone and absent-only sessions
-- are intentionally excluded. Historical attendance rows are not modified.

create or replace function public.t_day_summary(
  p_token text,
  p_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_tid uuid := public._teacher_id_from_token(p_token);
  v_day text;
  v_sessions jsonb;
begin
  if v_tid is null then
    return jsonb_build_object('ok', false, 'message', 'Login expired, please login again');
  end if;
  if p_date is null then
    return jsonb_build_object('ok', false, 'message', 'Choose a valid date');
  end if;

  v_day := (array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[extract(dow from p_date)::int + 1];

  select coalesce(jsonb_agg(x.session_data order by x.year, x.session_year desc, x.course_code, x.created_at), '[]'::jsonb)
    into v_sessions
  from (
    select
      s.year,
      s.session_year,
      s.course_code,
      s.created_at,
      jsonb_build_object(
        'id', s.id,
        'date', s.date,
        'year', s.year,
        'session_year', s.session_year,
        'course_code', s.course_code,
        'teacher_id', s.teacher_id,
        'teacher_name', t.name,
        'is_active', s.is_active,
        'expires_at', s.expires_at,
        'created_at', s.created_at,
        'present', counts.present,
        'late', counts.late,
        'absent', counts.absent,
        'excused', counts.excused,
        'total', counts.total,
        'class_size', (
          select count(*)
          from public.students st
          where st.year = s.year
            and st.session_year = s.session_year
            and st.status = 'active'
            and coalesce(st.is_archived, false) = false
        )
      ) as session_data
    from public.attendance_sessions s
    left join public.teachers t on t.id = s.teacher_id
    cross join lateral (
      select
        count(*) filter (where r.status = 'present') as present,
        count(*) filter (where r.status = 'late') as late,
        count(*) filter (where r.status = 'absent') as absent,
        count(*) filter (where r.status = 'excused') as excused,
        count(*) as total
      from public.attendance_records r
      where r.session_id = s.id
    ) counts
    where s.date = p_date
      and coalesce(s.is_archived, false) = false
      and exists (
        select 1
        from public.attendance_records r
        where r.session_id = s.id
          and r.status in ('present', 'late')
      )
  ) x;

  return jsonb_build_object(
    'ok', true,
    'date', p_date,
    'day', v_day,
    'sessions', v_sessions,
    'scheduled', '[]'::jsonb
  );
end
$function$;

revoke all on function public.t_day_summary(text, date) from public;
grant execute on function public.t_day_summary(text, date) to anon, authenticated;

-- Keep the existing two-argument function intact for callers that still use it.
-- The overload enables Day Summary to inspect a selected historical date while
-- retaining the original token validation and response shape.
create or replace function public.t_session_students(
  p_token text,
  p_session_id uuid,
  p_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_tid uuid := public._teacher_id_from_token(p_token);
  v_s public.attendance_sessions%rowtype;
  v_recs jsonb;
begin
  if v_tid is null then
    return jsonb_build_object('ok', false, 'message', 'Login expired, please login again');
  end if;
  if p_date is null then
    return jsonb_build_object('ok', false, 'message', 'Choose a valid date');
  end if;

  select * into v_s
  from public.attendance_sessions
  where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Session not found');
  end if;
  if v_s.date <> p_date then
    return jsonb_build_object('ok', false, 'message', 'Session date does not match the selected date');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'status', r.status,
    'marked_at', r.marked_at,
    'class_roll', st.class_roll,
    'reg_no', st.reg_no,
    'name', st.name,
    'is_irregular', st.is_irregular,
    'geo_status', r.geo_status,
    'geo_distance_m', r.geo_distance_m
  ) order by st.class_roll), '[]'::jsonb)
  into v_recs
  from public.attendance_records r
  join public.students st on st.id = r.student_id
  where r.session_id = p_session_id;

  return jsonb_build_object('ok', true, 'records', v_recs);
end
$function$;

revoke all on function public.t_session_students(text, uuid, date) from public;
grant execute on function public.t_session_students(text, uuid, date) to anon, authenticated;

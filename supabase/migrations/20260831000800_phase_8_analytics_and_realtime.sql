-- Phase 8: Question Performance Analytics & Realtime Broadcast Infrastructure

-- 1. Question Performance & Difficulty Calibration RPC
create or replace function api.admin_get_question_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  questions_json jsonb;
  summary_json jsonb;
  total_served bigint := 0;
  total_answers bigint := 0;
  total_correct bigint := 0;
  overall_accuracy numeric := 0.0;
begin
  if not private.is_admin() then
    raise exception 'admin authorization required' using errcode = '42501';
  end if;

  select
    coalesce(count(aq.id), 0),
    coalesce(count(aq.id) filter (where aq.answer_state <> 'NOT_ANSWERED'), 0),
    coalesce(count(aq.id) filter (where aq.is_correct), 0)
  into
    total_served,
    total_answers,
    total_correct
  from private.attempt_questions aq;

  if total_answers > 0 then
    overall_accuracy := round((total_correct::numeric / total_answers::numeric) * 100, 1);
  end if;

  select coalesce(jsonb_agg(q_row order by (q_row->>'times_served')::int desc, (q_row->>'category_name') asc), '[]'::jsonb)
  into questions_json
  from (
    select jsonb_build_object(
      'question_id', q.id,
      'version_id', v.id,
      'question_text', v.question_text,
      'category_id', c.id,
      'category_name', c.name,
      'equivalence_group_id', eg.id,
      'equivalence_group_name', eg.name,
      'difficulty', v.difficulty,
      'expected_seconds', v.expected_seconds,
      'is_active', (q.is_active and v.is_active and q.archived_at is null),
      'times_served', coalesce(q_stat.served_count, 0),
      'times_answered', coalesce(q_stat.answered_count, 0),
      'times_correct', coalesce(q_stat.correct_count, 0),
      'accuracy_percentage', case
        when coalesce(q_stat.answered_count, 0) > 0 then
          round((q_stat.correct_count::numeric / q_stat.answered_count::numeric) * 100, 1)
        else 0.0
      end,
      'average_response_ms', coalesce(q_stat.avg_response_ms, 0),
      'timeout_count', coalesce(q_stat.timeout_count, 0),
      'calibration_flag', case
        when coalesce(q_stat.answered_count, 0) >= 3 and v.difficulty = 'EASY' and (q_stat.correct_count::numeric / q_stat.answered_count::numeric) < 0.40 then 'TOO_HARD'
        when coalesce(q_stat.answered_count, 0) >= 3 and v.difficulty in ('HARD', 'VERY_HARD') and (q_stat.correct_count::numeric / q_stat.answered_count::numeric) > 0.85 then 'TOO_EASY'
        else 'BALANCED'
      end
    ) as q_row
    from private.questions q
    join private.question_versions v on v.id = q.current_version_id
    join private.categories c on c.id = q.category_id
    join private.equivalence_groups eg on eg.id = q.equivalence_group_id
    left join lateral (
      select
        count(aq.id)::int as served_count,
        count(aq.id) filter (where aq.answer_state <> 'NOT_ANSWERED')::int as answered_count,
        count(aq.id) filter (where aq.is_correct)::int as correct_count,
        coalesce(round(avg(aq.response_ms) filter (where aq.answer_state = 'ANSWERED')), 0)::int as avg_response_ms,
        count(aq.id) filter (where aq.answer_state = 'TIMED_OUT')::int as timeout_count
      from private.attempt_questions aq
      where aq.question_version_id = v.id
    ) q_stat on true
    where q.archived_at is null
  ) q_sub;

  summary_json := jsonb_build_object(
    'total_questions_in_bank', (select count(*) from private.questions where archived_at is null),
    'active_questions_count', (select count(*) from private.questions q join private.question_versions v on v.id = q.current_version_id where q.is_active and v.is_active and q.archived_at is null),
    'total_times_served', total_served,
    'total_answers_submitted', total_answers,
    'total_correct_answers', total_correct,
    'overall_accuracy_percentage', overall_accuracy
  );

  return jsonb_build_object(
    'summary', summary_json,
    'questions', questions_json
  );
end;
$$;

grant execute on function api.admin_get_question_analytics() to authenticated;

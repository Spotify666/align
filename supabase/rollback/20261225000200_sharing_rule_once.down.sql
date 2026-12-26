-- Undo 20261225000200: the policies ask private.can_view for every row again. The same people see
-- the same rows; only slower as accounts grow. Nothing stored is lost.
alter policy "profiles: read own or linked" on public.profiles using (private.can_view(id));
alter policy "analyses: read" on public.analyses using (private.can_view(owner_id));
alter policy "payloads: read" on public.analysis_payloads using (private.can_view(owner_id));
alter policy "observations: read" on public.observations using (private.can_view(owner_id));
alter policy "metrics: read" on public.metric_values using (private.can_view(owner_id));
alter policy "reports: read" on public.reports using (private.can_view(owner_id));
alter policy "baselines: read" on public.baselines using (private.can_view(owner_id));
alter policy "media: read" on public.media_objects using (private.can_view(owner_id));
alter policy "annotations: read" on public.annotations
  using (exists (select 1 from public.analyses a where a.id = analysis_id and private.can_view(a.owner_id)));
alter policy "assessments: coach and player read" on public.coach_assessments
  using ((select auth.uid()) = coach_id or exists (select 1 from public.analyses a where a.id = analysis_id and a.owner_id = (select auth.uid())));
drop function private.viewable();

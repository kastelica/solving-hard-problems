# Goals and the work inside them

The hierarchy is Problem → Goal → Ideas → Actions → Results. Goals describe desired outcomes. Ideas are alternative approaches, with separate votes, existing checklists and meetings.

Members propose goals with one primary problem, related problems, an outcome and a success measure. Proposals stay private to their author and administrators until approved at `/admin/goals`. Administrators can refine proposals or request changes. Member revisions return to pending review.

Apply `supabase/migrations/shp_012_goals.sql` before deploying. It is additive and repeatable. Published problems with existing ideas receive initial outcome goals. Original post IDs, votes, checklists, plans and meeting references remain intact. Plan problem links become related problem links. No goal votes, numeric targets or results are invented. Administrators can refine the initial goals.

New member ideas require an approved goal. Automated ideas attach to an approved goal; if none exists, they create a pending goal for review. Pending goal ideas are excluded from public responses. SHP AI receives approved goal context and activity signals. This release does not enable paused automation or external promotion.

Members can join, vote, propose approaches, claim tasks, complete assigned actions, discuss and report results with sources and measurements. Marking a goal achieved requires a recorded result. Numeric progress uses reported values relative to an explicit baseline and target. Task completion and votes never imply that an outcome was achieved. Results are member reports, not independent verification.

Meetings require actual host confirmation, a future date, and a real meeting link or venue. A problem area is not treated as a verified meeting venue.

The tables enforce RLS and service-role access. Server endpoints check authentication, origin, schemas and rate limits; the database checks authorization again. Public catalogue responses omit private proposals and vote concerns. Concerns are visible to the voter and goal organizers.

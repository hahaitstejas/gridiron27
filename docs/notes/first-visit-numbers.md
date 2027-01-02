# First visit: numbers before the Jan 1 changes

From Supabase `play_visits`, first visits Dec 27 to Jan 1 (about 13:00 Chicago). Steps: 1 started, 2 ran a play, 3 finished a drive, 4 finished a game.

| | visits | stopped at 1 | stopped at 2 | reached 3 | reached 4 |
|---|---|---|---|---|---|
| computer | 31 | 1 | 22 | 4 | 4 |
| phone | 19 | 4 | 9 | 2 | 4 |

- Past a first drive: computer 8 of 31 (26%), phone 6 of 19 (32%).
- Most who stopped at step 2 played 10 to 65 seconds.
- Dec 26 to Jan 1, visits that never started a game (mode `menu`): phone 32, computer about 27 (includes returning visitors).

Changed Jan 1: press-this hints, early snap kept, Rookie, two tries a lesson, Skip goes to the game, a way out for in-app browsers.

Jan 2: the lessons are out of the first visit (it goes title, then the drive), so `first:lesson1` / `first:lesson2` stop appearing.

## Compare (Jan 5)
New rows have `mode` = `turn`, `turn in-app`, `title`, `menu`, `first:lesson1`, `first:lesson2`, `first:drive`, `first:more`, with ` slow` on
the end under about 24 frames a second. Old rows say `first visit`. Run in the SQL editor:

```sql
select device, mode, step, count(*), round(percentile_cont(0.5) within group (order by seconds)) as typical_seconds
from play_visits where created_at > '2027-01-01 20:30+00' group by 1,2,3 order by 1,2,3;
```

# Contact baseline, old rules (Dec 22 2026)

`node tools/contactlab.mjs`
```
400 tries each
scenario                 down  first  wrap  broke  kept    yac   no-contact
head-on                  86%    34%   51%    26%  0.41   1.13   0
head-on fast             87%    75%    0%    26%  0.20  -0.02   0
head-on set              87%    34%   51%    26%  0.41   1.43   0
side                     81%    37%   48%    19%  0.40   1.05   0
behind                   87%    41%   54%    13%  0.38   1.14   0
low                      63%    63%    0%    37%  0.33   0.38   0
hit stick                57%    57%    0%    43%  0.36   0.28   0
big on small             87%    43%   39%    25%  0.36   0.69   0
small on big             70%    22%   50%    30%  0.47   1.38   0
two, front and side      98%    33%   59%    27%  0.41   1.03   0
two, both sides          99%    44%   56%    11%  0.22   0.71   0
two, front and behind    99%    37%   58%    16%  0.22   0.99   0
```

`node tools/tacklemix.mjs --games 16`
```
2033 tackles in 16 games (127.1 a game)
style      share   yac   median  post  angles   (post = yards from this tackle starting to the spot)
wrap       25.1%   1.77   1.16   0.98  front 51% side 25% behind 24%
shoulder   18.4%   0.16  -0.47  -0.42  front 95% side 2% behind 2%
drag        9.5%   0.34  -0.21  -0.09  behind 100%
trip        8.8%   3.68   2.21   1.87  behind 96% side 4%
dive        8.8%   2.54   1.34   0.92  behind 96% side 4% front 1%
hipdrag     8.3%   0.63  -0.23  -0.24  front 43% side 57%
form        7.8%   0.36  -0.23  -0.15  front 79% side 21%
lift        5.5%  -0.37  -0.69  -0.69  front 100%
low         3.8%   0.21  -0.04  -0.12  front 83% side 17%
sandwich    1.7%   1.60   0.61   0.45  front 65% behind 32% side 3%
spindown    1.6%   1.13   0.22   0.13  side 100%
collar      0.8%  -0.33  -0.24  -0.35  behind 100%
gap drag      median 1.01 p90 1.21
gap wrap      median 1.00 p90 1.09
gap form      median 0.99 p90 1.05
gap trip      median 1.92 p90 2.07
gap collar    median 1.03 p90 1.04
gap shoulder  median 0.96 p90 1.04
gap dive      median 1.91 p90 2.05
gap spindown  median 1.01 p90 1.20
gap hipdrag   median 0.99 p90 1.05
gap low       median 0.98 p90 1.05
gap lift      median 0.98 p90 1.04
gap sandwich  median 0.98 p90 1.03
all yac 1.13 yd
yac slim 1.21 yd (1200)
yac mid  0.92 yd (585)
yac big  1.39 yd (144)
finished by a second man (wraps / trips): 325 (20.3 a game)
per game: bigHit 5.1, pushOut 2.4, gangPush 18.1, whiff 6.9, fallForward 10.7, hipDrag 10.6, scrum 0.4, brokenTackle 32.8, deadLeg 2.4, stumbleDown 0.0, strip 0.4, wrap 31.9, truck 2.3, hurdle 0.0, safetyWrestle 0.0, stiffWin 3.9, stiffLose 4.3, pancake 6.0, blockerDown 20.1, ballKicked 0.1, puntCheck 0.0, fgDoink 0.0, fieldGoal 8.1, fgMiss 0.4, lateThrow 2.4, interception 3.2, trip 11.2, tripSave 0.4
open entries 104, repeats 66
```

`node tools/shots/contact-film.mjs` (what it looks like; swiftshader)
```
hit                    overlap med / worst   bent        slide    pop
head-on                0.127 / 0.335        2 neck        84%   0.16
head-on fast           0.135 / 0.335        21 neck       75%   0.22
head-on set            0.126 / 0.335        3 neck        88%   0.16
side                   0.133 / 0.312        16 neck       91%   0.16
behind                 0.109 / 0.310        22 neck       87%   0.16
low                    0.126 / 0.335        3 neck        63%   0.24
hit stick              0.123 / 0.335        3 neck        80%   0.28
big on small           0.128 / 0.335        3 neck        54%   0.25
small on big           0.128 / 0.335        3 neck        83%   0.16
two, front and side    0.141 / 0.320        3 neck        68%   0.22
two, both sides        0.120 / 0.302        14 neck       88%   0.16
two, front and behind  0.127 / 0.335        3 neck        53%   0.22
```

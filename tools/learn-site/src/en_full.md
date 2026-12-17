# JindoCloud Core Algorithms Handbook v3.1

## How to read this handbook

Every algorithm JindoCloud uses is explained in the same order: **the problem → the intuition → the steps → a worked example by hand → Python code → how Jindo uses it → what it achieves and where it stops working**. Work each example on paper first, then run the code to check your answer. When a judge asks “how does your algorithm actually do that?”, the student who can draw the example on a whiteboard gives the best answer.

**Relationship to the technical document**: this handbook is the teaching version of *JindoMed Intelligent Bed Transport System · Technical Document v3.1*. The technical document sets the rules; where the two disagree, the technical document wins. The examples here are simplified so they can be worked by hand (fixed time slots, a one-dimensional filter and so on), and each chapter says where it simplifies. Main changes in v3.1: dispatch now uses “strict priority” layered assignment (Chapter 6); route time and penalties are kept apart (Chapter 5); space-time A\* checks the start first (Chapter 7); for deadlock we only claim “prevention, detection, backing off and human intervention”, never a guarantee (Chapters 7 and 8); experiments use four comparison groups and 30 + 30 seeds (Chapter 11).

**Origins and real-world use**: the last section of each chapter gives the algorithm’s original paper, where it is used today, and clickable references. The same text appears at the bottom of each experiment in the interactive “JindoCloud Algorithm Lab”, so you can read and experiment side by side.

**Prerequisites**: basic Python (lists, dictionaries, functions, loops). Install the libraries once:

```bash
pip install networkx scipy numpy opencv-python
```

**Chapters and the technical document**

| Chapter | Algorithm | Module | Technical document section |
| --- | --- | --- | --- |
| 1 | Graphs (nodes and edges) | Digital map service | 10 |
| 2 | Priority queue, heap, aging | Task management | 5.4 |
| 3 | Dijkstra | Path planning, dispatch cost matrix | 6.2, 7.2 |
| 4 | A\* | Path planning | 7.2 |
| 5 | Time-dependent cost, elevator model | Dispatch engine, monitoring engine | 6.3, 9.4 |
| 6 | Hungarian algorithm | Dispatch engine (assignment) | 6.2 |
| 7 | Space-time A\*, reservation table, CBS | Dispatch engine (staggering) | 6.4 |
| 8 | Deadlock and the wait-for graph | Traffic management | 8.3 |
| 9 | Kalman filter | Real-time monitoring engine | 9.3 |
| 10 | Detection, tracking, homography | Real-time monitoring engine (CCTV) | 9.2 |
| 11 | Controlled experiments and statistics | Validation | 6.7 |

**One example runs through the whole book**: Chapter 1 draws a small “hospital floor”, and every later chapter calculates on the same graph. Copy it onto paper first and the later chapters become much easier. Every number in this handbook is a teaching assumption, not a measurement.

## Chapter 1 Graphs: turning the hospital into nodes and edges

**The problem**: a computer cannot read a floor plan. Before it can find a route, the floor must become a structure it can calculate with: a **graph**.

**The intuition**: think of a metro map. Stations are “nodes”, the track between two stations is an “edge”, and the minutes marked on the track are the “weight”. A hospital is the same: junctions, doorways and elevator landings are nodes, corridors are edges, and the time to pass a corridor is the weight.

*Diagram: the example floor: 8 nodes, 11 corridors*

### 1.1 Key terms

| Term | Meaning | In Jindo |
| --- | --- | --- |
| Node (vertex) | A location | Junction, ward door, elevator landing, passing bay, charging point |
| Edge | A path you can take directly between two nodes | One stretch of corridor |
| Weight (cost) | The “price” of using that edge | Travel time, plus penalties for crowding, turns and ramps |
| Undirected / directed graph | Whether an edge works in both directions | Most corridors are two-way; one-way passages use directed edges |
| Path | A chain of connected nodes | One transport route |
| Path cost | The sum of the edge weights along a path | Estimated transport time |

### 1.2 A graph in Python

The simplest form is an “adjacency list”: a dictionary that records, for every node, which nodes it can reach directly and at what cost. This is the graph above:

```python
EDGES = [("S","A",4), ("S","B",2), ("B","A",1), ("A","C",5), ("B","C",8),
         ("B","D",9), ("C","D",2), ("C","T",6), ("D","T",3), ("S","X",3), ("X","Y",2)]
POS = {"S":(0,0), "B":(2,0), "A":(2,1), "C":(7,1), "D":(9,1),
       "T":(10,3), "X":(-3,0), "Y":(-5,0)}

graph = {}                          # adjacency list
for u, v, w in EDGES:               # corridors are two-way, so add both directions
    graph.setdefault(u, []).append((v, w))
    graph.setdefault(v, []).append((u, w))

print(graph["B"])   # [('S', 2), ('A', 1), ('C', 8), ('D', 9)]
```

NetworkX is more convenient, and every later algorithm can call it directly:

```python
import networkx as nx
G = nx.Graph()
for u, v, w in EDGES:
    G.add_edge(u, v, weight=w)
nx.set_node_attributes(G, POS, "pos")
```

### 1.3 From floor plan to graph

The full procedure is in technical document section 10: upload the floor plan, calibrate the scale, place nodes, connect corridors, label attributes. Two common mistakes:

- **Too few nodes**: if a ward door between two junctions has no node, the robot cannot stop at that door.
- **Forgetting one-way rules and width**: if a narrow corridor is treated as two lanes, two robots can be let in at once and get stuck face to face (Chapter 8).

**Key point**: every later algorithm is just a different way of “moving across this graph”. If the graph is wrong, even the best algorithm computes the wrong route.

### 1.4 Origins and real-world use

**Origin**: in 1736 the mathematician Leonhard Euler studied the “Seven Bridges of Königsberg”: can you walk across all seven bridges of the city, crossing each exactly once? He reduced the four land masses to “points” and the bridges to “lines”, and proved that no such walk exists. The paper is widely seen as the start of graph theory. JindoCloud’s digital map service uses the same idea: corridor junctions, elevator lobbies and ward doors become nodes, corridors become edges weighted by travel time, and every route algorithm then runs on that graph.

**Real-world use**

- Transport route planning: road and rail networks are represented as graphs; navigation systems compute routes on them and must also handle details such as banned turns.
- Internet routing: in the OSPF protocol every router holds the same map of the network topology and builds a shortest-path tree from it.

**Further reading**: [Euler (1736). Solutio problematis ad geometriam situs pertinentis](https://scholarlycommons.pacific.edu/euler-works/53); [Bast et al. (2015). Route Planning in Transportation Networks](https://arxiv.org/abs/1504.05140); [RFC 2328: OSPF Version 2](https://www.rfc-editor.org/rfc/rfc2328)

## Chapter 2 Priority queues and task ordering

**The problem**: a dozen transport requests are waiting at the same time. Which goes first? Emergencies must go first, but routine tasks cannot wait forever.

**The intuition**: like triage in an emergency department. Patients are not seen in arrival order; the sicker go first. But a nurse will also bring forward someone who has waited too long.

### 2.1 The heap: always get the most important item at once

The standard way to build a priority queue is a “heap”. Think of a knockout tournament bracket: each level sends the more important item upward, so the top is always the most important task. Adding a task or taking the top one only needs a few comparisons along one path: about 10 comparisons for 1,000 tasks (log₂1000 ≈ 10).

Python’s built-in `heapq` is a “min-heap” (the smallest value is on top), so we store the negative score and the highest score comes out first:

```python
import heapq, itertools

queue = []
counter = itertools.count()      # with equal scores, first in comes out first

def push(task_id, score):
    heapq.heappush(queue, (-score, next(counter), task_id))

def pop():
    neg_score, _, task_id = heapq.heappop(queue)
    return task_id, -neg_score

push("T-0011", 100)   # P3 routine
push("T-0012", 500)   # P1 urgent
push("T-0013", 200)   # P2 scheduled
print(pop())          # ('T-0012', 500)
```

### 2.2 Dynamic score and “aging”

Sorting only by level causes “starvation”: as long as urgent tasks keep arriving, routine tasks never get a turn. Jindo uses the dynamic score of technical document 5.4:

```latex
\text{score} = B_{\text{level}} + k_{age}\cdot t_{\text{waited}} + k_{due}\cdot \max\!\left(0,\ 1-\frac{t_{\text{to deadline}}}{T_{\text{lead}}}\right)
```

**Worked example** (assume k\_age = 5 points per minute; first two terms only):

| Time | Task A: P3 routine, base 100 | Task B: P2 scheduled, base 200, just ordered | Who is first |
| --- | --- | --- | --- |
| A has waited 0 min | 100 | 200 | B |
| A has waited 10 min | 100 + 5×10 = 150 | 200 | B |
| A has waited 20 min | 100 + 5×20 = 200 | 200 | Tie: A arrived first |
| A has waited 25 min | 225 | 200 | A |

Conclusion: k\_age decides “how long before a routine task catches up with the next level”. Here 20 minutes equals the P3 waiting limit in the technical document, which is why the value was chosen.

**The score changes over time; what about the heap?** A heap only compares scores when items go in; if a score changes later, it does not reorder itself. The simplest reliable approach: in every dispatch cycle (1–2 seconds), recompute all waiting scores and rebuild the heap with `heapq.heapify`. A hospital only has a few dozen waiting tasks at once, so rebuilding takes microseconds.

```python
def rebuild(waiting_tasks, now):
    items = [(-score(t, now), t.seq, t.id) for t in waiting_tasks]
    heapq.heapify(items)        # O(n), n is small
    return items
```

### 2.3 How Jindo uses it

- At the start of each dispatch cycle the queue is rebuilt and every waiting task, with its score, is passed to the dispatch engine (Chapter 6). Not only the top few: otherwise a robot that can only take routine orders may sit idle because all the top candidates are isolation orders.
- **P0 does not compete in the queue**; ordering it triggers preemption immediately. The project uses “strict priority”: aging only crosses levels among P2–P4, so P0 and P1 can never be overtaken, and whenever an eligible robot is free, P1 is assigned before P2–P4 (6.4).
- A charge nurse overriding priority = changing that task’s level directly, written to the audit log.

**What it achieves and its limits**: the dynamic score puts emergencies first, and routine tasks gain score the longer they wait. But when the fleet is overloaded or eligibility is short, aging alone cannot remove starvation; overdue alerts and human takeover are needed (technical document 5.6). The k values are set by people: too large and routine tasks jump ahead of emergencies, too small and they starve. The right approach is the controlled experiment of Chapter 11: try different k values in simulation and see which keeps both “urgent completion time” and “longest routine wait” acceptable.

### 2.4 Origins and real-world use

**Origin**: a priority queue does the most important work first, but low-priority requests may never get a turn, which is called “starvation”. In 1964 Leonard Kleinrock published “A delay dependent queue discipline” in *Naval Research Logistics Quarterly*: each request’s priority starts at zero and rises linearly with waiting time, at a rate set by its priority class. JindoCloud’s aging score is exactly this idea: urgent orders go first, but routine orders gain score the longer they wait and are never put off indefinitely.

**Real-world use**

- Hong Kong public hospital emergency triage: patients are sorted into five categories (critical, emergency, urgent, semi-urgent, non-urgent) and seen by clinical need, not arrival order.
- Operations research on robotic warehouses: studies still build on this kind of “rises with waiting time” dynamic priority to order warehouse tasks.

**Further reading**: [Kleinrock (1964). A delay dependent queue discipline](https://doi.org/10.1002/nav.3800110306); [Legislative Council paper: Accident and emergency services in public hospitals (triage)](https://www.legco.gov.hk/yr12-13/chinese/panels/hs/papers/hs0318cb2-758-9-c.pdf)

## Chapter 3 Dijkstra’s shortest path

**The problem**: from ward S to the CT room T, which route is fastest? On paper you can see it at a glance, but a hospital has hundreds of nodes, so we need a method that is guaranteed to find the best route.

**The intuition**: imagine pouring a drop of water at S. It spreads out along the corridors, flowing at different speeds in each one. The time the water *first* reaches a junction is the shortest time to that junction. Dijkstra’s algorithm simulates this on a computer: **each time, it settles the unsettled node that is currently closest to the start**.

### 3.1 The steps

1. Set every node’s “tentative distance” to ∞ and the start to 0.
2. From the unsettled nodes, take the one with the smallest tentative distance, u, and mark it “settled”.
3. For each neighbour v of u: if “u’s distance + the cost of edge u→v” is smaller than v’s current tentative distance, update v and record “v’s previous step is u”. This step is called **relaxation**.
4. Repeat 2–3 until the goal is settled; then follow the “previous step” records back from the goal to the start to get the route.

Step 2, “take the smallest”, is exactly what the heap of Chapter 2 does.

### 3.2 Worked example: S → T

Using the graph from Chapter 1. Each row is one “take”; the right side shows every node’s tentative distance after that take (bold = updated in this step):

| Step | Taken | A | B | C | D | T | X | Y |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | — | ∞ | ∞ | ∞ | ∞ | ∞ | ∞ | ∞ |
| 1 | S (0) | **4** | **2** | ∞ | ∞ | ∞ | **3** | ∞ |
| 2 | B (2) | **3** (via B) | ✓ | **10** | **11** | ∞ | 3 | ∞ |
| 3 | A (3) | ✓ | ✓ | **8** (via A) | 11 | ∞ | 3 | ∞ |
| 4 | X (3) | ✓ | ✓ | 8 | 11 | ∞ | ✓ | **5** |
| 5 | Y (5) | ✓ | ✓ | 8 | 11 | ∞ | ✓ | ✓ |
| 6 | C (8) | ✓ | ✓ | ✓ | **10** (via C) | **14** | ✓ | ✓ |
| 7 | D (10) | ✓ | ✓ | ✓ | ✓ | **13** (via D) | ✓ | ✓ |
| 8 | T (13) | Goal settled, stop |  |  |  |  |  |  |

Trace back: T ← D ← C ← A ← B ← S. **Shortest route S → B → A → C → D → T, 13 seconds in total** (2 + 1 + 5 + 2 + 3).

Notice two things: ① going straight S→A takes 4 s, but via B it takes only 3 s; the relaxation in step 2 updated it. ② The algorithm spent two steps on X and Y, which lie in the opposite direction, simply because they are close to the start. Dijkstra does not know which way the goal is. A\* in Chapter 4 removes this waste.

### 3.3 Python code

```python
import heapq

def dijkstra(graph, start, goal):
    dist = {start: 0}
    prev = {}
    pq = [(0, start)]
    done = set()
    while pq:
        d, u = heapq.heappop(pq)
        if u in done:
            continue                 # an old record of the same node, skip
        done.add(u)
        if u == goal:
            break
        for v, w in graph[u]:
            nd = d + w
            if nd < dist.get(v, float("inf")):   # relaxation
                dist[v] = nd
                prev[v] = u
                heapq.heappush(pq, (nd, v))
    path = [goal]
    while path[-1] != start:
        path.append(prev[path[-1]])
    return path[::-1], dist[goal]

print(dijkstra(graph, "S", "T"))   # (['S', 'B', 'A', 'C', 'D', 'T'], 13)
```

With NetworkX it is one line: `nx.dijkstra_path(G, "S", "T")`. Writing it yourself once is for understanding; production code can use the library.

### 3.4 Why it is always right

As long as no cost is negative, when a node is “taken” there cannot be a shorter path to it: any other path must first pass some node with a larger distance and then add a non-negative cost, which only makes it longer. That is why corridor costs must never be negative (to “reward” a route, reduce its cost; never use a negative number).

### 3.5 How Jindo uses it

- **Dispatch cost matrix**: running Dijkstra once from a robot’s position (with no goal, across the whole graph) gives its time to every task start at once, exactly what the matrix of Chapter 6 needs. In NetworkX this is `single_source_dijkstra_path_length`.
- **What it achieves**: always optimal; with a heap the complexity is about O((V + E) log V), usually fast for a graph of a few hundred nodes. State the computer and graph size, then measure the actual time.
- **Limit**: it searches evenly in every direction, so from one start to one goal it does useless work. That is A\*’s job.

### 3.6 Origins and real-world use

**Origin**: in 1959 Edsger Dijkstra published his shortest-path method in *Numerische Mathematik*; the paper is only three pages long (pp. 269–271). Each step settles the “closest unsettled” node, and as long as no cost is negative it is guaranteed to find the shortest route. More than sixty years later it is still a basic algorithm in network routing and navigation software.

**Real-world use**

- Internet routers: OSPF routers run Dijkstra on their link-state database to compute the routing table.

**Further reading**: [Dijkstra (1959). A note on two problems in connexion with graphs](https://doi.org/10.1007/BF01386390); [RFC 2328: OSPF Version 2](https://www.rfc-editor.org/rfc/rfc2328)

## Chapter 4 A\* search

**The problem**: in Chapter 3 Dijkstra spent effort on X and Y, although the CT room is clearly in the other direction. Can the search have a “sense of direction” without losing its guarantee of finding the shortest route?

**The intuition**: looking for a shop in a mall, you head roughly in its direction first. A\* adds an “estimate of how much is left” to Dijkstra’s “how far we have already come”.

### 4.1 The core formula

```latex
f(n) = g(n) + h(n)
```

- g(n): the known actual cost from the start to n (the same as Dijkstra’s distance).
- h(n): the **estimated** cost from n to the goal, called the “heuristic”.
- Each time, take the node with the smallest f; every other step is identical to Dijkstra. If every h is 0, A\* is Dijkstra.

**When is a heuristic safe?** h(n) must never overestimate the true remaining cost; this is called “admissible”. As long as it is admissible, the route A\* finds is guaranteed to be the shortest. Here we use “straight-line distance ÷ top speed” (top speed 1 m/s): a robot cannot travel shorter than a straight line or faster than its top speed, so this never overestimates.

### 4.2 Compute the heuristic first

The goal T is at (10, 3). For example h(C) = √((10−7)² + (3−1)²) = √13 ≈ 3.61.

| Node | S | B | A | C | D | T | X | Y |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| h (s) | 10.44 | 8.54 | 8.25 | 3.61 | 2.24 | 0 | 13.34 | 15.30 |

### 4.3 Worked example: S → T

| Step | Taken (f = g + h) | Nodes added or updated |
| --- | --- | --- |
| 1 | S (0 + 10.44 = 10.44) | A: g4, f12.25; B: g2, f10.54; X: g3, f16.34 |
| 2 | B (2 + 8.54 = 10.54) | A updated to g3, f11.25; C: g10, f13.61; D: g11, f13.24 |
| 3 | A (3 + 8.25 = 11.25) | C updated to g8, f11.61 |
| 4 | C (8 + 3.61 = 11.61) | D updated to g10, f12.24; T: g14, f14 |
| 5 | D (10 + 2.24 = 12.24) | T updated to g13, f13 |
| 6 | T (13 + 0 = 13) | Goal, stop |

Same result as Dijkstra: **S → B → A → C → D → T, 13 seconds**. The difference is here:

|  | Dijkstra | A\* |
| --- | --- | --- |
| Nodes taken | 8 (including X, Y) | 6 |
| What happens to X | Taken and processed | f = 16.34 is larger than the answer 13, never taken |
| What happens to Y | Taken and processed | Never even added |

On this 8-node graph it saves only 2 nodes; on a hospital floor with hundreds of nodes and corridors in every direction, whole regions in the wrong direction are skipped.

### 4.4 What if the heuristic overestimates?

Try multiplying h by 3 (exercise 3). The search rushes harder toward the goal and takes fewer nodes, but it may miss the truly shortest route. This is “weighted A\*”: speed bought at the cost of optimality. A hospital graph is small, so Jindo does not need that trade and keeps the heuristic admissible.

### 4.5 Python code

```python
import math, networkx as nx

def h(n, goal):
    (x1, y1), (x2, y2) = POS[n], POS[goal]
    return math.hypot(x2 - x1, y2 - y1) / 1.0      # ÷ top speed 1 m/s

print(nx.astar_path(G, "S", "T", heuristic=h, weight="weight"))
# ['S', 'B', 'A', 'C', 'D', 'T']
```

If you implement it yourself: the heap holds f = g + h, **which only decides what to expand next**; relaxing a neighbour must use the true g. If you simply change `(nd, v)` in the Chapter 3 code to `(nd + h(v, goal), v)`, the `d` you pop is actually f, and `nd = d + w` adds h in again. Counterexample: S→A is 2, A→G is 2, S→G is 5, h(A) = 2; the wrong version answers 5, the correct answer is 4. The version below keeps g and f apart (run and checked: the two examples below and this counterexample all give the right result):

```python
import heapq, math

def h(n, goal):
    (x1, y1), (x2, y2) = POS[n], POS[goal]
    return math.hypot(x2 - x1, y2 - y1) / 1.0      # ÷ top speed 1 m/s

def astar(graph, start, goal):
    g = {start: 0}                    # g: true cost from the start to here
    prev = {}
    pq = [(h(start, goal), start)]    # the heap holds f = g + h, only to choose what to expand
    done = set()
    while pq:
        f, u = heapq.heappop(pq)
        if u in done:
            continue
        done.add(u)
        if u == goal:
            path = [goal]
            while path[-1] != start:
                path.append(prev[path[-1]])
            return path[::-1], g[goal]
        for v, w in graph[u]:
            ng = g[u] + w             # key: use g[u], not the popped f
            if ng < g.get(v, float("inf")):
                g[v] = ng
                prev[v] = u
                heapq.heappush(pq, (ng + h(v, goal), v))
    return None, float("inf")         # the goal cannot be reached

print(astar(graph, "S", "T"))   # (['S', 'B', 'A', 'C', 'D', 'T'], 13)
print(astar(graph, "S", "S"))   # (['S'], 0)
```

This version never reopens a closed node, so it is only guaranteed optimal when the heuristic is consistent (h(u) ≤ w(u,v) + h(v)); this chapter’s straight-line distance ÷ top speed satisfies that.

### 4.6 How Jindo uses it

- A\* on a single floor; Dijkstra across floors (technical document 7.2). The old version said “across floors, adding the shortest elevator ride to h still never overestimates”. That is not always true: when the elevator is away from the straight line, horizontal distance plus elevator time can overestimate, and A\* may miss the shortest route. A hospital graph has only a few hundred nodes, so Dijkstra is fast enough. Also, when several routes have the same cost, A\* and Dijkstra may pick different ones; acceptance tests compare cost and feasibility, not the route itself.
- An edge’s cost is not just distance; it also includes crowding, turns and ramps (Chapter 5). These penalties only make the true cost larger, so “straight-line distance ÷ top speed” stays admissible.
- **Limit**: A\* plans for one robot. When several move at once they compete for the same fast corridor; Chapter 7 solves that.

### 4.7 Origins and real-world use

**Origin**: in 1968 Peter Hart, Nils Nilsson and Bertram Raphael of the Stanford Research Institute published the A\* algorithm in *IEEE Transactions on Systems Science and Cybernetics*. It adds a heuristic “estimate of how far is left” to Dijkstra and proves that, as long as the estimate never overestimates, A\* still finds the shortest route while searching fewer nodes. Section 4.4, “what if it overestimates”, is exactly the paper’s core condition.

**Real-world use**

- Vehicle navigation: road route planning builds on Dijkstra-type search, sped up with A\*-style goal direction and preprocessing.

**Further reading**: [Hart, Nilsson & Raphael (1968). A Formal Basis for the Heuristic Determination of Minimum Cost Paths](https://doi.org/10.1109/TSSC.1968.300136); [Bast et al. (2015). Route Planning in Transportation Networks](https://arxiv.org/abs/1504.05140)

## Chapter 5 Avoiding crowds: time-dependent cost and the elevator waiting model

**The problem**: the shortest route is not always the fastest. When a corridor is packed or a long queue waits at the elevator, the route should change. How do the algorithms of Chapters 3–4 “know” where it is crowded?

**The intuition**: the algorithm itself does not change; **the edge costs do**. A crowded corridor gets a higher cost, and the algorithm naturally goes around it. This is what the Brief calls “patient-aware navigation”.

### 5.1 The cost formula

```latex
\begin{aligned}
\text{durationS}(e,t) &= \frac{L_e}{v_e(\rho_e(t))} + W_{elev}(e,t), \qquad v_e(\rho) = \frac{v_e}{1+\alpha\,\rho} \\
\text{penaltyS}(e) &= \beta\,n_{turn} + \gamma\,q_e \\
c(e,t) &= \text{durationS}(e,t) + \text{penaltyS}(e)
\end{aligned}
```

| Part | Meaning | Example |
| --- | --- | --- |
| L/v | Time to pass an empty corridor | 10 m ÷ 0.6 m/s ≈ 17 s |
| 1 + αρ | Crowds slow you down: v(ρ) = v ÷ (1 + αρ), so the passing time is multiplied by (1 + αρ); ρ runs from 0 (empty) to 1 (full). This is real time (durationS), counted once | α = 1.5, ρ = 0.8 → factor 2.2 |
| β·n\_turn | Turn penalty (penaltyS): the extra discomfort for the patient, used only to compare routes and never moves the clock; the real time lost slowing for a turn is measured and goes into durationS | 2 s per turn |
| γ·q | Comfort penalty (penaltyS): ramps, thresholds, rough floor | 5 s per threshold |
| W\_elev | If this edge is “take the elevator”, add the predicted wait (durationS) | See 5.4 |

Everything added is positive, so the conditions of Chapter 3 (“no negative costs”) and Chapter 4 (“the heuristic never overestimates”) still hold. Routes are compared with c(e,t), but every stretch of route outputs three separate items (technical document 6.3): durationS (real time: ETA, the clock and reservations use only this), penaltyS (comfort penalty: only for comparing routes) and resourceIntervals (when this stretch is occupied: waiting for an elevator occupies only the lobby; the car is occupied only from entering to leaving). The check: for the same route, switching comfort penalties on or off must leave the ETA and occupied times exactly the same.

### 5.2 Worked example: corridor A–C gets crowded

The shortest route of Chapter 3 uses A–C (5 s when empty). Now the camera sees A–C is crowded: ρ = 0.8, with α = 1.5:

```latex
c(A\text{–}C) = 5 \times (1 + 1.5 \times 0.8) = 5 \times 2.2 = 11
```

Other edges unchanged, recompute the candidate routes:

| Route | Corridor empty | A–C crowded |
| --- | --- | --- |
| S → B → A → C → D → T | 2 + 1 + 5 + 2 + 3 = **13** | 2 + 1 + 11 + 2 + 3 = 19 |
| S → B → C → D → T | 2 + 8 + 2 + 3 = 15 | 15 |
| S → B → D → T | 2 + 9 + 3 = 14 | **14** |

When it is crowded, Dijkstra or A\* automatically chooses **S → B → D → T (14 s)**, 5 s faster than forcing the old route. Not one line of the algorithm changed, only the costs. (Checked by program.)

### 5.3 Where ρ comes from: three sources and exponential smoothing

1. **Other robots’ reservations**: the reservation table shows a stretch will be occupied when I arrive (Chapter 7).
2. **CCTV people counts**: ρ = people in the camera region ÷ the stretch’s capacity (Chapter 10).
3. **Historical pattern**: the past average for the same time of day.

A single frame is noisy (a group may just happen to walk past), so “exponential smoothing” blends the new observation with the old value:

```latex
\hat\rho_{\text{new}} = (1-\lambda)\,\hat\rho_{\text{old}} + \lambda\,\rho_{\text{observed}}
```

Example: old value 0.3, this time 0.9, λ = 0.2 → 0.8 × 0.3 + 0.2 × 0.9 = 0.42. A larger λ reacts faster but is more easily thrown by one-off events; the elevator cycle T is learned with the same formula. This is the simplest explainable way for “the algorithm to improve with real operating data”.

**What “time-dependent” means**: if the robot will only reach a stretch in 3 minutes, use the crowding *in 3 minutes*, not now. In practice: while planning, keep adding up arrival times and look up the reservation table and historical average for that moment. Note: this handbook and the first system version both take a “cost snapshot” at each planning run. A truly time-varying shortest-path search must put arrival time into the search state and needs the “first in, not later out” (FIFO) condition (Orda & Rom 1990); this is listed as an advanced direction.

### 5.4 The elevator waiting model

```latex
W_{wait} = \left(\left\lfloor \frac{Q_{\text{bed}}}{k} \right\rfloor + 0.5\right) \cdot T_{\text{cycle}} + \lambda \cdot Q_{\text{people}}, \qquad W_{edge} = W_{wait} + T_{\text{ride}}
```

Q\_bed = beds queuing ahead of you, k = beds per trip, T = average time for the elevator to complete one round trip, λ·Q\_people = extra delay from ordinary passengers. ⌊ ⌋ means round down.

**Why 0.5 · T**: when you arrive, the car is somewhere in its cycle; on average you wait half a cycle for it to come round. “The average wait is about half the interval between departures” is the classic approximation of elevator traffic analysis. Each full car-load of beds ahead adds one more cycle. W\_wait counts only the wait; the ride time T\_ride is added on the elevator edge, so nothing is counted twice. (The old version used ⌈(Q+1)/k⌉ · T, which already included your own trip and then added the ride time again.)

**Example** (assumed values: k = 1, T = 1.5 min, λ = 0.1 min per person; walking to elevator B takes 1 min more than to A; both ride times are equal and left out of the comparison):

|  | Beds queuing | People queuing | Predicted wait | Plus extra walking | Total |
| --- | --- | --- | --- | --- | --- |
| Elevator A | 4 | 6 | (4 + 0.5) × 1.5 + 0.6 = 7.35 | 0 | 7.35 min |
| Elevator B | 0 | 2 | 0.5 × 1.5 + 0.2 = 0.95 | 1 | **1.95 min** |

The model picks B. This prediction is only used to choose the route and compute the ETA; whether a robot may enter the elevator must be confirmed by the elevator interface (lift control): car arrived, door open, enough space. CCTV cannot replace that (technical document 8.5). The model is kept deliberately simple: every number can be explained to a nurse and a judge. With more data it could become a queueing-theory model or a machine-learning prediction, but the interface stays the same: queue in, predicted minutes out.

### 5.5 Python code

```python
ALPHA = 1.5
crowd = {("A", "C"): 0.8}            # from the monitoring engine

def cost(u, v, attr):
    rho = crowd.get((u, v), crowd.get((v, u), 0.0))
    return attr["weight"] * (1 + ALPHA * rho)

print(nx.dijkstra_path(G, "S", "T", weight=cost))   # ['S', 'B', 'D', 'T']
```

NetworkX lets `weight=` be a function, called whenever an edge’s cost is needed, so as soon as crowding is updated the next plan reflects it.

**What it achieves and its limits**: the cost formula puts “fast” and “comfortable” on one scale, simple and controllable; but α, β and γ are set by people and must be tuned with the experiments of Chapter 11. Predicted crowding may also be wrong, so the dispatch engine replans when the deviation is too large (technical document 6.6).

### 5.6 A turn penalty must know where you came from

The cost function in 5.5 only receives (u, v, attributes), so it cannot tell whether the robot turns at u; that depends on the node **before** u. The fix is to make the search state “(current node, previous node)”. This is the same as finding a shortest path on the edge-based graph (pseudo-dual graph): each corridor becomes a node, each turn becomes an edge, and the turn cost becomes an ordinary edge weight (Winter 2002).

**Example (run and checked)**: there are two routes from S to G. S → P → Q → G is 11 s long with 2 turns; S → R → G is 11.2 s with 1 turn.

```python
import heapq, math
POS = {"S": (0, 0), "P": (4, 0), "Q": (4, 3), "G": (8, 3), "R": (0, 3)}
EDGES = {("S", "P"): 4, ("P", "Q"): 3, ("Q", "G"): 4, ("S", "R"): 3, ("R", "G"): 8.2}
graph = {}
for (a, b), w in EDGES.items():
    graph.setdefault(a, []).append((b, w))
    graph.setdefault(b, []).append((a, w))

def is_turn(a, b, c, limit_deg=30):           # angle between a->b and b->c
    (x1, y1), (x2, y2), (x3, y3) = POS[a], POS[b], POS[c]
    v1, v2 = (x2 - x1, y2 - y1), (x3 - x2, y3 - y2)
    cos = (v1[0]*v2[0] + v1[1]*v2[1]) / (math.hypot(*v1) * math.hypot(*v2))
    return cos < math.cos(math.radians(limit_deg))

def turn_dijkstra(start, goal, beta):
    pq = [(0.0, start, None, [start])]          # state = (node, previous node)
    best = {}
    while pq:
        d, u, prev, path = heapq.heappop(pq)
        if u == goal:
            return path, round(d, 2)
        if best.get((u, prev), 1e9) <= d:
            continue
        best[(u, prev)] = d
        for v, w in graph[u]:
            c = w + (beta if prev is not None and is_turn(prev, u, v) else 0)
            heapq.heappush(pq, (d + c, v, u, path + [v]))

print(turn_dijkstra("S", "G", beta=0))   # (['S', 'P', 'Q', 'G'], 11.0)
print(turn_dijkstra("S", "G", beta=2))   # (['S', 'R', 'G'], 13.2)
```

Without a turn penalty the shorter route wins; with 2 s per turn the smoother route wins (13.2 against 15). A hospital floor has only a few hundred nodes, so even with more states it stays fast (measure the actual time).

### 5.7 Origins and real-world use

**Origin (turn costs)**: real route costs are not only distance: turns need slowing down and crowded corridors need walking pace. In 2002 Stephan Winter published “Modeling Costs of Turns in Route Planning” in *GeoInformatica*, pointing out that costs also arise when “leaving one edge and entering the next”, such as banned turns and turn angles. JindoCloud’s search state “(node, previous node)” plus the turn cost β uses exactly this idea.

**Origin (elevator waits)**: elevator engineers have long designed buildings with the “round-trip time method”: compute the time one car needs for a round in the busy period, divide by the number of cars to get the “interval”, and the average wait is about half the interval. Gina Barney and others compiled the method into an industry handbook, and Rory Smith’s paper at the 2012 Symposium on Lift and Escalator Technologies still builds on it to discuss improvements. The formula in 5.4 is a simplified teaching version, not the industry formula: work out how many cycles you must wait, multiply by the round-trip time, then add half a cycle.

**Real-world use**

- Parcel delivery routes: UPS’s routing software avoids unnecessary left turns (traffic drives on the right in the US) and can add about 20 seconds of penalty for an undesirable left turn.
- Navigation apps: real driving navigation must account for turn costs and banned turns, such as U-turns.
- Building design: consultants use the round-trip time method to estimate how many elevators a building needs.
- Destination dispatch: passengers enter their destination floor in the lobby, and the group controller scores every car and assigns the best one before boarding.

**Further reading**: [Winter (2002). Modeling Costs of Turns in Route Planning](https://doi.org/10.1023/A:1020853410145); [Why UPS trucks (almost) never turn left (CNN)](https://www.cbs58.com/news/why-ups-trucks-almost-never-turn-left); [Smith (2012). Traffic Analysis based on the Up Peak Round Trip Time method](https://liftescalatorlibrary.org/paper_indexing/papers/00000036.pdf); Barney (2003). *Elevator Traffic Handbook: Theory and Practice* (book, no public link)

## Chapter 6 Assigning robots: the Hungarian algorithm

**The problem**: 3 idle robots and 3 waiting tasks. Which pairing gives the smallest “total time for all robots to reach their beds”?

**The intuition**: “the nearest one goes” sounds reasonable, but it often lets one robot grab a task another robot needed more. The Hungarian algorithm considers every combination together in one table, is guaranteed to find the pairing with the smallest total, and does not need to list every possibility (n robots have n! pairings; 10 robots have 3.6 million).

### 6.1 The cost matrix

Each cell is the predicted minutes from “robot → task start” (computed with Dijkstra from Chapter 3, crowding included). Assumed values:

|  | T1 | T2 | T3 |
| --- | --- | --- | --- |
| R1 | 4 | 1 | 3 |
| R2 | 2 | 0 | 5 |
| R3 | 3 | 2 | 2 |

**“The nearest one goes” (greedy)**: take the smallest in the whole table first, R2→T2 (0), then the smallest of what is left, R3→T3 (2), and finally R1→T1 (4). **6 minutes in total**.

### 6.2 The Hungarian algorithm step by step

Key idea: **subtracting the same number from a whole row (or column) does not change which pairing is best**, because every pairing takes exactly one cell from each row and each column, so all of them drop by the same amount. Note the condition: every row and every column must be paired (a square matrix, everything assigned). When there are fewer robots than tasks, some tasks get no robot and this no longer holds (see 6.4). So we can keep subtracting until we can find a set of zeros with “one in each row and one in each column”.

**Step 1: row reduction** (subtract each row’s minimum: 1, 0, 2)

|  | T1 | T2 | T3 |
| --- | --- | --- | --- |
| R1 | 3 | 0 | 2 |
| R2 | 2 | 0 | 5 |
| R3 | 1 | 0 | 0 |

**Step 2: column reduction** (subtract each column’s minimum: 1, 0, 0)

|  | T1 | T2 | T3 |
| --- | --- | --- | --- |
| R1 | 2 | 0 | 2 |
| R2 | 1 | 0 | 5 |
| R3 | 0 | 0 | 0 |

**Step 3: cover all the zeros with as few lines as possible**. One line covers column T2 and one covers row R3: only 2 lines. Fewer than 3 lines means we cannot yet find 3 zeros in different rows and columns.

**Step 4: adjust**. The uncovered cells are R1T1 = 2, R1T3 = 2, R2T1 = 1, R2T3 = 5; the smallest is 1. Subtract 1 from every uncovered cell and add 1 to the cell covered by both lines (R3T2):

|  | T1 | T2 | T3 |
| --- | --- | --- | --- |
| R1 | 1 | **0** | 1 |
| R2 | **0** | 0 | 4 |
| R3 | 0 | 1 | **0** |

**Step 5: assign**. Now 3 lines are needed to cover all the zeros, which means a full pairing exists. Start with rows that have only one zero: R1 can only take T2; R3 has zeros at T1 and T3, but R2 only has T1 left, so R2→T1 and R3→T3.

**Result: R1→T2 (1) + R2→T1 (2) + R3→T3 (2) = 5 minutes** (using the original table), less than greedy’s 6. Listing all 6 pairings to check: 6, 11, 5, 9, 7, 6; the smallest is indeed 5.

### 6.3 Python code

```python
import numpy as np
from scipy.optimize import linear_sum_assignment

C = np.array([[4, 1, 3],
              [2, 0, 5],
              [3, 2, 2]])
rows, cols = linear_sum_assignment(C)
for r, c in zip(rows, cols):
    print(f"R{r+1} -> T{c+1}  ({C[r, c]} min)")
print("total", C[rows, cols].sum())     # 5
```

Different numbers of robots and tasks also work (say 5 robots and 3 tasks); the function pairs only 3.

### 6.4 How Jindo uses it

- **Strict-priority layered assignment** (technical document 6.2): P0 never goes through the matrix. The other tasks are split into two layers: layer 1 is every P1 task, assigned against every eligible idle robot; layer 2 uses the robots that are left, against every P2–P4 task. In each layer the cost is C = ETA + battery penalty + reassignment penalty − M × (1 + S̃), all in seconds; S̃ is the score normalised to 0–1 within the layer, and M is a “service reward”, a constant larger than any ETA in the building (for example 3,600 s). The formula does three things: ① assign whenever possible (every eligible pairing has a negative cost); ② when robots are short, higher scores are assigned first; ③ once the set of assigned tasks is fixed, the total ETA is as small as possible. Ineligible pairs (for example a normal robot and an isolation order) are marked unavailable (np.inf), and each robot also gets a zero-cost “stand by” option, so a legal pairing always exists. The old version “multiplied priority into the ETA”, which with fewer robots than tasks could assign the low-priority order first: one robot, P1 20 s away, P4 10 s away, costs 20 × 4 = 80 against 10 × 1.6 = 16, so the algorithm chose P4. The old version also said “subtracting a score has no effect at all”, which is only true when every order gets a robot. Code below (run and checked).
- **Rolling assignment**: run every 1–2 s; tasks already docked are excluded; empty robots already on the way may take part but carry a reassignment penalty, so a robot does not “turn back halfway”.
- **P0 emergencies** do not wait for the batch; they take the “available, eligible and fastest” robot at once. If none exists, the task waits, an alert goes out immediately, and every cycle tries again.
- **What it achieves**: guarantees the lowest total cost for the current batch (this layer); complexity about O(n³). State the computer, number of robots and tasks, then measure the actual time; do not just write “milliseconds”.
- **Limit**: it only sees “this batch now” and does not know what will arrive in 2 minutes. Historical data could park idle robots near “busy wards” in advance (future feature).

**Code for layered assignment** (run and checked; matches the acceptance examples of technical document 6.2):

```python
import numpy as np
from scipy.optimize import linear_sum_assignment

M = 3600   # service reward (s): larger than any ETA in the building

def assign_layer(eta, score, ok):
    """eta: robots × tasks in seconds; score: each task's 0–1 score; ok: eligible or not"""
    n_r, n_t = eta.shape
    C = np.full((n_r, n_t + n_r), np.inf)         # n_r extra columns = each robot's "stand by"
    for i in range(n_r):
        for j in range(n_t):
            if ok[i, j]:
                C[i, j] = eta[i, j] - M * (1 + score[j])
        C[i, n_t + i] = 0                          # standing by costs 0
    rows, cols = linear_sum_assignment(C)
    return [(int(i), int(j)) for i, j in zip(rows, cols) if j < n_t]

# Example 1: one robot, P1 20 s away, P4 10 s away -> layer 1 holds only P1
print(assign_layer(np.array([[20.]]), np.array([1.0]), np.array([[True]])))
# Example 2: R1 and R2 can only take T1, R3 can take T2 or T3 -> at most two pairs
eta = np.array([[30, 0, 0], [40, 0, 0], [0, 50, 60]], float)
ok = np.array([[1, 0, 0], [1, 0, 0], [0, 1, 1]], bool)
print(assign_layer(eta, np.array([0.5, 0.5, 0.5]), ok))
```

The output is \[(0, 0)\] and \[(0, 0), (2, 1)\]: example 1 sends the robot to P1; example 2 pairs R1→T1 and R3→T2, and R2 stands by. The real system calls this once for the P1 layer, removes the robots used, then calls it once for the P2–P4 layer.

**Tip**: the SORT tracker in Chapter 10 also uses the Hungarian algorithm, pairing “last frame’s targets” with “this frame’s detection boxes”. Same algorithm, completely different job.

### 6.5 Origins and real-world use

**Origin**: in 1955 Harold Kuhn published the Hungarian algorithm in *Naval Research Logistics Quarterly* to solve the “assignment problem”: give n jobs to n people so the total score is best. The name comes from the two Hungarian mathematicians whose work it builds on, Kőnig and Egerváry. Kuhn solved 12 × 12 problems with pencil and paper in under two hours each. James Munkres later studied it further, so it is also called the Kuhn–Munkres (KM) algorithm.

**Real-world use**

- Ride-hailing dispatch (research case): a 2019 study using DiDi data treated drivers and orders as the two sides of a bipartite graph and paired them with the KM algorithm. It is a research paper and does not represent how DiDi’s whole system works.
- Image tracking: the SORT tracker uses the Hungarian algorithm to pair new detection boxes with targets already being tracked (Chapter 10).

**Further reading**: [Kuhn (1955). The Hungarian method for the assignment problem](https://doi.org/10.1002/nav.3800020109); [Zhou et al. (2019). Dispatch study using DiDi data (research case)](https://arxiv.org/abs/1910.02591)

**Supplementary references**: [Munkres (1957). Algorithms for the Assignment and Transportation Problems](https://doi.org/10.1137/0105003); [Gerkey & Matarić (2004). A Formal Analysis and Taxonomy of Task Allocation in Multi-Robot Systems](https://doi.org/10.1177/0278364904045564) (JindoCloud’s one-robot-one-task assignment per round is an ST-SR-IA problem in this taxonomy). Note: SciPy’s `linear_sum_assignment` uses a modified Jonker–Volgenant algorithm, which solves the same kind of problem as the Hungarian algorithm but is not the same algorithm.

## Chapter 7 Staggering several robots: space-time A\* and the reservation table

**The problem**: Chapters 3–5 plan a route for one robot. When two start at the same time and both pass the same junction, their individual “fastest routes” collide there. In research this is called **multi-agent path finding (MAPF)**.

**The intuition**: aircraft have not only routes but also a “timetable”. One runway serves many aircraft, as long as they do not use it at the same moment. So we plan not only “where to go” but also “when to be where”.

### 7.1 Two kinds of conflict

| Conflict | Meaning | Example |
| --- | --- | --- |
| Vertex conflict | Two robots reach the same node at the same moment | Two beds enter junction J together |
| Edge conflict (swap) | Two robots travel the same stretch in opposite directions at the same moment | Two beds face each other in a narrow corridor |

Technical document 6.4 also requires a third check: the **following conflict**, the minimum gap between two robots travelling in the same direction. The teaching code in this chapter represents occupancy as “node + time slot” and allows only one robot per node per moment, which limits the following distance indirectly; real beds are long, so a separate gap must be set from the vehicle length and braking distance.

### 7.2 Prioritised planning + reservation table (Cooperative A\*)

1. Sort by priority: urgent tasks are planned first.
2. The first robot plans with “space-time A\*” and writes every (node, time) and (stretch, time) it will occupy into the “reservation table”.
3. When the second robot plans, cells already in the table cannot be used, so it chooses a detour or waits somewhere. Then it writes its own cells in.
4. And so on.

**Two differences from ordinary A\***: ① the search state is not a “node” but “(node, time)”; ② besides moving to a neighbour, there is one more action: **wait in place for one time slot**.

### 7.3 Worked example

R1 (P1 urgent) goes from W through junction J to E; R2 (P3 routine) goes from N through J to S. Each stretch takes 1 time slot. If each plans alone, both reach J at t = 1.

*Diagram: if R2 waits one slot at N, it does not collide with R1 at the junction*

| Step | What happens | Result |
| --- | --- | --- |
| 1 | R1 plans first; the table is empty | W(0) → J(1) → E(2); reserve (W,0), (J,1), (E,2) and keep E after arriving |
| 2 | R2 plans and wants to enter J at t = 1 | (J, 1) is reserved by R1 → not allowed |
| 3 | R2’s other option: wait one slot at N | N(0) → N(1) → J(2) → S(3) |
| 4 | Reserve R2’s cells | The two robots never share a cell |

### 7.4 Python code (teaching version, run and checked)

```python
import heapq

def st_astar(graph, start, goal, h, reserved, t0=0, horizon=50):
    """Space-time A* (teaching version): each stretch takes 1 time slot; waiting in place is allowed."""
    if (start, t0) in reserved:             # the start is already occupied at departure
        return None
    open_ = [(h(start), t0, start)]
    came = {(start, t0): None}
    while open_:
        f, t, u = heapq.heappop(open_)
        if u == goal:
            path = [(u, t)]
            while came[path[-1]] is not None:
                path.append(came[path[-1]])
            return path[::-1]
        if t - t0 >= horizon:
            continue
        for v in [u] + graph[u]:            # [u] = wait one time slot in place
            nt = t + 1
            if (v, nt) in reserved:          # vertex conflict
                continue
            if (v, u, t) in reserved:        # edge conflict: the other robot takes this stretch the other way
                continue
            if (v, nt) not in came:
                came[(v, nt)] = (u, t)
                heapq.heappush(open_, (nt - t0 + h(v), nt, v))
    return None

def reserve(path, reserved, hold=10):
    for (u, t), (v, _) in zip(path, path[1:]):
        reserved.add((u, t))
        reserved.add((u, v, t))
    goal, tg = path[-1]
    for tt in range(tg, tg + hold):          # keep the goal for a while after arriving
        reserved.add((goal, tt))

graph = {"W": ["J"], "N": ["J"], "E": ["J"], "S": ["J"], "J": ["W", "N", "E", "S"]}
reserved = set()
p1 = st_astar(graph, "W", "E", lambda n: {"W": 2, "J": 1, "E": 0}.get(n, 2), reserved)
reserve(p1, reserved)
p2 = st_astar(graph, "N", "S", lambda n: {"N": 2, "J": 1, "S": 0}.get(n, 2), reserved)
print(p1)   # [('W', 0), ('J', 1), ('E', 2)]
print(p2)   # [('N', 0), ('N', 1), ('J', 2), ('S', 3)]
```

Both versions check the start first: if (start, t0) is already in the table, they return None straight away and report to the dispatcher. Also test these cases: two robots sharing a start, two robots taking the same stretch in opposite directions (swap), no route, staying at the goal, and a delay that crosses the time window. This code only handles time-slot occupancy of nodes and stretches, not the real shape of a bed (its swept envelope).

**Two tests you can run directly** (append to the teaching code; run and checked):

```python
# Test 1: the start is occupied -> None
r2 = {("N", 0)}
print(st_astar(graph, "N", "S", lambda n: 0, r2))      # None

# Test 2: a corridor A–B with a single stretch, two robots head-on (robot A to B, robot B to A)
g2 = {"A": ["B"], "B": ["A"]}
r3 = set()
pa = st_astar(g2, "A", "B", lambda n: 0, r3)
reserve(pa, r3, hold=1)
pb = st_astar(g2, "B", "A", lambda n: 0, r3)
print(pa, pb)                                          # [('A', 0), ('B', 1)] None
```

Test 2 is worth discussing: the first robot did not treat robot B’s current position as occupied, so it planned to drive into the node where robot B stands; the second robot can neither wait nor move and returns None. This shows two things: ① before planning, register every robot’s current position as occupied; ② a single-lane corridor without a passing bay cannot be solved by space-time A\*; it needs the “reserve the whole corridor” rule of Chapter 8.

The teaching version is correct under its own assumptions: every step costs 1 time slot and cost equals time, so all paths reaching the same (node, time) cost the same, and “first come, first kept” is fine. In real use it has two gaps: real stretches take different numbers of time slots, and after a robot stops at its goal, nothing checks whether someone else later reserved a pass through that node.

**Advanced version (discrete-time teaching, run and checked)**: each edge has its own duration (in time slots) and cost; states are recorded and relaxed with `best_g`; the whole time a robot spends on an edge is checked and reserved; the goal only counts as reached if it stays free for the whole hold. A move costs its duration + 0.01, so when “waiting” and “detouring” take the same time, the robot chooses to wait.

```python
import heapq

def st_astar(graph, start, goal, h, res_nodes, res_edges, t0=0, horizon=120, hold=10):
    """graph[u] = [(v, slots, cost), ...]; res_nodes = {(node, t)}; res_edges = {(u, v, t)}"""
    if (start, t0) in res_nodes:                       # the start is already occupied at departure
        return None
    open_heap = [(h(start), 0.0, t0, start)]
    best_g = {(start, t0): 0.0}
    came = {(start, t0): None}
    while open_heap:
        f, g, t, u = heapq.heappop(open_heap)
        if g > best_g.get((u, t), float("inf")):
            continue                                   # an older, worse record
        if u == goal and all((goal, tt) not in res_nodes for tt in range(t, t + hold)):
            path = [(u, t)]
            while came[path[-1]] is not None:
                path.append(came[path[-1]])
            return path[::-1]
        if t - t0 >= horizon:
            continue
        for v, dt, cost in [(u, 1, 1.0)] + graph[u]:   # first option = wait 1 time slot in place
            nt = t + dt
            if nt - t0 > horizon or (v, nt) in res_nodes:
                continue
            if v != u and any((u, v, tt) in res_edges or (v, u, tt) in res_edges
                              for tt in range(t, nt)):
                continue                               # the stretch is taken during the move
            ng = g + cost
            if ng < best_g.get((v, nt), float("inf")):
                best_g[(v, nt)] = ng
                came[(v, nt)] = (u, t)
                heapq.heappush(open_heap, (ng + h(v), ng, nt, v))
    return None                                        # retry next cycle or wait in place

def reserve_path(path, res_nodes, res_edges, hold=10):
    for (u, t1), (v, t2) in zip(path, path[1:]):
        res_nodes.add((u, t1))
        if u != v:
            for tt in range(t1, t2):
                res_edges.add((u, v, tt))
    goal, tg = path[-1]
    for tt in range(tg, tg + hold):
        res_nodes.add((goal, tt))

def build(edges):                                      # move cost = duration + 0.01
    g = {}
    for a, b, slots in edges:
        g.setdefault(a, []).append((b, slots, slots + 0.01))
        g.setdefault(b, []).append((a, slots, slots + 0.01))
    return g
```

| Test | Result |
| --- | --- |
| The W–J–E / N–J–S junction above | Same as the teaching version: R2 waits one slot at N |
| The Chapter 1 graph, S → T, real walking times | S(0) → B(2) → A(3) → C(8) → D(10) → T(13), the 13-second shortest route |
| A low-priority robot’s goal is J, while a high-priority robot passes J at t = 3 | The teaching version parks at J from t = 1 and collides at t = 3; the advanced version gives way first and parks at J only from t = 4 |
| After the first robot reserves its route, a second robot goes B → T, without the + 0.01 | It detours B → C → D → C → T instead of waiting (T is held by the first robot until t = 22); with + 0.01 it waits instead and still arrives at t = 23. It waits at junction C, so a real system should also make “waiting at a junction” cost more than “waiting at a passing bay” |

The standard next step for production is Safe Interval Path Planning (SIPP; Phillips & Likhachev 2011): instead of fixed time slots it searches each node’s “safe time intervals”, which makes the search smaller and allows continuous time.

### 7.5 The rolling window (and how it relates to WHCA\*)

A hospital keeps changing: someone blocks the way, an elevator is late, a new task arrives. A precise timetable for 10 minutes from now is meaningless. So only one “window” ahead (for example 60–120 s) is planned precisely, with an ordinary A\* estimate after it; the plan is redone every dispatch cycle and the window rolls forward. This borrows the “rolling window” idea of Silver’s (2005) WHCA\*. But Silver’s WHCA\* also uses a hierarchical heuristic (HCA\*), which this handbook does not implement, so the accurate name is “rolling-window prioritised space-time A\*”. The window end rule (technical document 6.4): stretches already granted stay unchanged and only the rest is replanned; a partial path may only end at a waiting area marked on the map (passing bay, elevator lobby, standby point), never at a junction or in front of an elevator door; if no legal partial path exists, keep the current safe state and hand over to a person.

### 7.6 The optimal method CBS (only as a benchmark)

Conflict-Based Search (Sharon et al., 2015) is guaranteed to find the solution with “the shortest total time over all robots”, in two levels:

- **Low level**: each robot finds its own route with A\*.
- **High level**: check for conflicts. If there is one, branch in two: branch one forbids R1 from being at that point at that moment, branch two forbids R2; each is replanned, and the search continues from the branch with the lowest total cost.

It is optimal, but with many conflicts the number of branches explodes. Jindo uses prioritised planning for real-time dispatch and only uses CBS offline to compute the “theoretical optimum”, to show how close our solution comes.

### 7.7 What it achieves and its limits

|  | Prioritised planning (Jindo, real time) | CBS (benchmark) |
| --- | --- | --- |
| Speed | Fast: one space-time A\* per robot | Very slow with many conflicts |
| Solution quality | Not guaranteed optimal | Guaranteed optimal |
| Always finds a solution? | In extreme crowding a low-priority robot may find none (wait for the next cycle) | Finds one whenever one exists |
| Fit with hospital needs | Naturally “emergencies first” | Looks only at the total, not at who is urgent |

The limit in the third row is reduced in two ways. First, the map rule: every stopping point (bedside, department, charging point, standby point) sits on a branch off the main corridor, so a robot waiting at its start or goal blocks nobody. This borrows the “well-formed infrastructure” idea of Čáp et al. (2015); their proof needs further conditions, so we use it only as a map design rule and do not claim a solution is always found. Second, the traffic management of Chapter 8: even when a plan is imperfect, stretch-by-stretch permits prevent collisions during execution, and robots stuck waiting on each other are detected and handled, with a person taking over when needed. Warehouse robot companies (such as the Kiva system, Wurman et al., 2008) and the open-source Open-RMF all use this kind of “reservation / timetable” approach.

### 7.8 Origins and real-world use

**Origin**: in 2005 David Silver presented “Cooperative Pathfinding” at the AIIDE conference, on making many characters move at once without colliding. His “Cooperative A\*” extends the search space from the plane to “space × time”, plans one character at a time, and writes each planned position and time into a shared “reservation table”; later characters treat reserved cells as obstacles. WHCA\* adds a hierarchical heuristic and a rolling time window; section 7.5 of this handbook borrows only the rolling window. Čáp et al. (2015) proved that on a “well-formed” map (between any two stopping points there is a route that passes no other stopping point and has enough clearance, plus conditions on start and goal positions and the vehicle model), revised prioritised planning always succeeds. JindoCloud borrows the idea only as a map design rule and does not claim the same guarantee. The later SIPP replaces cell-by-cell, second-by-second search with “safe intervals” and keeps optimality and completeness within its own model.

**Real-world use**

- Real-time strategy games: the paper originally targeted strategy games where many units must find paths at once.
- Automated warehouses: Kiva Systems (now Amazon Robotics) warehouses coordinate hundreds of robots carrying shelves.

**Further reading**: [Silver (2005). Cooperative Pathfinding](https://doi.org/10.1609/aiide.v1i1.18726); [Wurman, D’Andrea & Mountz (2008). Coordinating Hundreds of Cooperative, Autonomous Vehicles in Warehouses](https://doi.org/10.1609/aimag.v29i1.2082)

**Supplementary references**: [Čáp, Novák, Kleiner, Selecký & Pěchouček (2015). Prioritized Planning Algorithms for Trajectory Coordination of Multiple Mobile Robots](https://doi.org/10.1109/TASE.2015.2445780); [Phillips & Likhachev (2011). SIPP: Safe Interval Path Planning for Dynamic Environments](https://doi.org/10.1109/ICRA.2011.5980306); [Sharon, Stern, Felner & Sturtevant (2015). Conflict-based search for optimal multi-agent pathfinding](https://doi.org/10.1016/j.artint.2014.11.006)

## Chapter 8 Deadlock: four conditions and the wait-for graph

**The problem**: two beds meet face to face in a narrow corridor and neither can reverse, so neither can move. This is **deadlock**: a group of robots each waiting for another to release a resource, forever. In a hospital it means a patient stuck in the middle of a corridor.

**The intuition**: four drivers at a crossroads without traffic lights, each waiting for the car on the right to go first, so nobody moves.

### 8.1 The four conditions of deadlock (Coffman et al., 1971)

Deadlock needs **all four conditions at once**. Truly breaking any one of them prevents it. But a real system cannot always break one completely (for example, a robot cannot back off when the passing bay is occupied), so Jindo arranges its rules in four layers, prevention, detection, backing off and human intervention, and never says “deadlock can never happen”:

| Condition | Meaning | What it looks like in Jindo | How it is broken |
| --- | --- | --- | --- |
| Mutual exclusion | A resource can serve only one user at a time | A narrow corridor fits one bed at a time | Cannot be broken (a physical limit) |
| Hold and wait | Holding some resources while waiting for others | Already in the corridor, waiting for the exit | **Reserve a single-lane corridor whole**: take “the whole corridor + exit” at once, or nothing |
| No preemption | Nobody can take your resource away | A bed cannot be “driven through” | **Give way at passing bays**: a lower-priority robot can be asked to back into a bay or move sideways |
| Circular wait | A waits for B, B for C, C for A | Three robots stuck on a loop corridor | **Wait-for graph detection**: when a cycle appears, apply the rules of 8.4; if nobody can back off, hand over to a person |

### 8.2 Why “reserve the whole corridor” stops head-on meetings in narrow corridors

Suppose a narrow corridor runs between junctions P and Q in three stretches. With “stretch by stretch” reservations, R1 enters the first stretch from P and R2 enters the third from Q; both requests are legal, they meet in the middle, and they are stuck. If the rule is “before entering, take the whole corridor + the far exit node at once”, then once R1 has it, R2’s request must fail and R2 waits outside Q, so a head-on meeting cannot happen. The price is lower use of narrow corridors, so long corridors get passing bays that split them into shorter sections. This assumes every robot strictly obeys its permits, and a permit is released only after the rear of the robot (with the bed) has left.

### 8.3 The wait-for graph and finding cycles

Treat each robot as a point and draw an arrow A → B when “A is waiting for B to release a resource”. **A cycle in the graph = deadlock**.

*Diagram: a cycle in the wait-for graph means deadlock*

**Finding a cycle with depth-first search (DFS)**: give every point one of three colours: white (not visited), grey (on the current path), black (finished). Follow the arrows; **if you reach a grey point, you have come back round, so there is a cycle**.

By hand (starting at R4):

| Step | Reached | Current path (grey) | Decision |
| --- | --- | --- | --- |
| 1 | R4 | R4 | Mark R4 grey, follow the arrow to R1 |
| 2 | R1 | R4 → R1 | Mark R1 grey, go to R2 |
| 3 | R2 | R4 → R1 → R2 | Mark R2 grey, go to R3 |
| 4 | R3 | R4 → R1 → R2 → R3 | Mark R3 grey; its arrow points to R1 |
| 5 | R1 | — | **R1 is already grey → cycle: R1 → R2 → R3 → R1** |

Note that R4 is not on the cycle: it is only waiting and will move once the cycle is broken. So the resolution looks for the lowest priority **on the cycle** (R3, P4).

```python
import networkx as nx

W = nx.DiGraph()
W.add_edges_from([("R4", "R1"), ("R1", "R2"), ("R2", "R3"), ("R3", "R1")])
try:
    cycle = nx.find_cycle(W, source="R4")
    print(cycle)   # [('R1', 'R2'), ('R2', 'R3'), ('R3', 'R1')]
except nx.NetworkXNoCycle:
    print("no deadlock")
```

Writing the DFS yourself takes about 20 lines (exercise 6).

### 8.4 How Jindo uses it

- **Prevention first**: whole-corridor reservation + passing bays stop most deadlocks from ever happening.
- **Detection as the backstop**: whenever a robot is told to wait, the waiting relation is added to the wait-for graph and checked for cycles. Few robots wait at once in a hospital, so this takes almost no time.
- **Resolution rules**: ① check whether each robot on the cycle has a free route back to the nearest passing bay; ② among the robots that can back off, the lowest-priority one releases the stretches it has “reserved but not entered”, backs off and replans; ③ if none can back off, ask a robot queued behind one of them to back off first (at most 2 levels); ④ if that still fails, alert the dispatcher. Every resolution is logged for the “deadlock count” of the controlled experiment.
- **Taking back a permit waits for confirmation** (technical document 8.2): when giving way, cancellation or a P0 preemption needs to take back another robot’s permit, the state first becomes “waiting for confirmation” (REVOKE\_PENDING), and only when the robot reports it has not entered the stretch may it be granted to another robot; if the robot reports it has already entered, the take-back is cancelled. The wait-for graph also records only requests that are genuinely blocked right now.
- **What it achieves and its limits**: the prevention rules are simple and reliable, at the price of slightly lower use of narrow corridors; recovery needs “somewhere to back off to”, so the map must have enough passing bays, one of the automatic checks before the digital map is published (technical document 10.2).

### 8.5 Origins and real-world use

**Origin**: deadlock comes from operating systems: several programs each hold resources while waiting for each other’s. In 1971 Coffman, Elphick and Shoshani set out in *ACM Computing Surveys* the four necessary conditions for deadlock: mutual exclusion, hold and wait, no preemption and circular wait. In 1972 Richard Holt represented “who is waiting for what” as a directed graph, where a cycle means deadlock. JindoCloud treats narrow corridors as “resources” and robots as “programs”, and uses the same method to detect and break deadlocks.

**Real-world use**

- Databases: MySQL’s InnoDB engine detects transaction deadlocks automatically and rolls back the smaller transaction to break the cycle.
- AGV fleet dispatch: dispatch systems make narrow aisles exclusive zones that admit one robot at a time, while the others queue at waiting points.

**Further reading**: [Coffman, Elphick & Shoshani (1971). System Deadlocks](https://doi.org/10.1145/356586.356588); [Holt (1972). Some Deadlock Properties of Computer Systems](https://doi.org/10.1145/356603.356607); [MySQL Reference Manual: InnoDB Deadlock Detection](https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlock-detection.html)

## Chapter 9 The Kalman filter: turning two inaccurate numbers into a more accurate one

**The problem**: a robot estimates how far it has travelled from wheel odometry, but wheels slip and the error grows; CCTV can also see where the bed is, but image recognition has errors too. When the two numbers disagree, which do you trust?

**The intuition**: trust both, weighted by how “trustworthy” each is. Listen more to whichever is less uncertain. The Kalman filter (Kalman, 1960) is the standard way to do this; Apollo’s lunar navigation used it.

### 9.1 Two steps, repeated

Let x be the position (metres travelled along the current stretch) and P “how uncertain I am about x” (a variance; its square root is roughly the error in metres).

**① Predict** (with no new message, move forward at the current speed; uncertainty grows):

```latex
x^{-} = x + v\,\Delta t, \qquad P^{-} = P + q\,\Delta t
```

**② Correct** (a measurement z arrives with uncertainty R):

```latex
K = \frac{P^{-}}{P^{-} + R}, \qquad x = x^{-} + K\,(z - x^{-}), \qquad P = (1-K)\,P^{-}
```

K is the “Kalman gain”, between 0 and 1: a very accurate measurement (small R) → K close to 1, almost fully trust the measurement; a very poor measurement (large R) → K close to 0, almost ignore it.

### 9.2 Worked example (checked by program)

Settings (all assumed): speed v = 0.5 m/s; odometry uncertainty grows by q = 0.05 m² per second; CCTV uncertainty R = 0.25 m² (error about 0.5 m); a node position is almost exact, R = 0.0004 m² (error about 2 cm).

**Keep units consistent**: here q is “per second” (0.05 m²/s). The system version in 9.4 uses the odometry increment |Δd| instead, with a coefficient “per metre”. Only at a constant 0.5 m/s does 0.05 m²/s equal 0.1 m²/m; at varying speed they are not equivalent and each must be calibrated by measurement. Also, the standard deviation this example computes (about 0.3 m) is the model’s estimate, not a measured error, and it does not guarantee being more accurate than a single source every time.

| Time | What happens | Calculation | x (m) | P | Approx. error |
| --- | --- | --- | --- | --- | --- |
| 0 s | Start | — | 10.000 | 0.040 | ± 0.20 m |
| 2 s | Predict | x = 10 + 0.5×2; P = 0.04 + 0.05×2 | 11.000 | 0.140 | ± 0.37 m |
| 2 s | CCTV sees 11.4 | K = 0.14 ÷ (0.14 + 0.25) = 0.359; x = 11 + 0.359×0.4 | 11.144 | 0.090 | ± 0.30 m |
| 3 s | Predict | x = 11.144 + 0.5; P = 0.090 + 0.05 | 11.644 | 0.140 | ± 0.37 m |
| 3 s | Passes a node (position 12.0) | K = 0.140 ÷ (0.140 + 0.0004) = 0.997 | 11.999 | 0.0004 | ± 0.02 m |

Three observations: ① CCTV says 11.4 and odometry says 11.0; the filtered 11.144 leans toward odometry because odometry is more trustworthy at this moment; ② the fused posterior standard deviation (about 0.30 m) is smaller than either source’s, but this is the model’s estimate, not a measured error; ③ when passing a node K ≈ 1 and the position “resets” straight to 12.0, which is why floor nodes matter so much.

### 9.3 Python code

```python
class Kalman1D:
    def __init__(self, x, P, q):
        self.x, self.P, self.q = x, P, q

    def predict(self, v, dt):
        self.x += v * dt
        self.P += self.q * dt

    def update(self, z, R):
        K = self.P / (self.P + R)
        self.x += K * (z - self.x)
        self.P *= (1 - K)
        return K

kf = Kalman1D(x=10.0, P=0.04, q=0.05)
kf.predict(v=0.5, dt=2); print(kf.update(z=11.4, R=0.25), kf.x)   # 0.359 11.144
kf.predict(v=0.5, dt=1); kf.update(z=12.0, R=0.0004); print(kf.x) # 11.999
```

This teaching `update` is a “pure filter” with no gating. In the system, gating sits outside it: first check whether the reading is within 3σ, and only then call `update` (9.4).

### 9.4 How Jindo uses it

- Each robot keeps a one-dimensional filter for its current stretch. Each heartbeat’s odometry increment Δd drives the **predict** step: x⁻ = x + Δd, P⁻ = P + q·|Δd|; odometry is the motion input and is used only here. **Correction** uses only independent observations: the CCTV position (use a larger R for beds, because the bottom of the detection box is not exactly at the bed’s centre) and node events (tiny R). Feeding odometry in again as a correction would count the same drifting data twice, and P would shrink with no new information. The 9.2 example follows this rule: the two corrections come from CCTV and from a node.
- When the large screen redraws 20–30 times a second it only “predicts”, so icons move smoothly; it “corrects” when a message arrives.
- **Position mismatch alert**: raised only when |z − x⁻| > 3√(P⁻ + R) three times in a row, which means one source has a problem (wrong bed identified, robot slipping). The response is to alert the dispatcher, not to stop the robot automatically, unless the robot also reports a fault, such as a missed node.
- **Limits**: q and R must be estimated from measurements; the one-dimensional version only tracks position along a stretch, and turns and junction interiors need a two-dimensional version (the state becomes a vector and P a matrix; the principle is the same).

**Gate abnormal readings first**: when an observation differs from the prediction by more than 3σ (σ = √(P⁻ + R)), that reading is not used for correction; only three rejections in a row raise an alert. “Accept the reading?” and “raise an alert?” are two separate decisions, and the Kalman experiment in the Algorithm Lab shows the difference. This uses a one-dimensional distance, unlike DeepSORT’s four-dimensional Mahalanobis gating. Also, “same stretch, same direction” only narrows the candidates and cannot by itself identify the bed; and an “all black” line-sensor reading at a junction cannot reset the position to high confidence. “Three in a row” is counted per observation source and per robot–bed association. When the robot stands still, odometry does not change and P does not grow on its own, so a separate “how long without a new observation” time limit is needed; missing observations, falling confidence and recovery all need rules. To check whether fusion is really more accurate, use independent ground truth (such as floor markers), plus multi-point camera calibration, distortion correction and occlusion test samples.

### 9.5 Origins and real-world use

**Origin**: in 1960 Rudolf Kalman published “A New Approach to Linear Filtering and Prediction Problems”, a recursive optimal estimation method: at each step, predict with a model, then correct with the new measurement according to how trustworthy it is, without storing the whole history. After hearing Kalman’s lecture, Stanley Schmidt of NASA Ames Research Center extended the method to nonlinear lunar navigation for the Apollo programme.

**Real-world use**

- Space navigation: Apollo missions fused several data sources to estimate the spacecraft’s position and velocity.
- Air traffic management: the same family of methods fuses radar, GPS measurements and predicted tracks to estimate each aircraft’s position today.

**Further reading**: [Kalman (1960). A New Approach to Linear Filtering and Prediction Problems](https://doi.org/10.1115/1.3662552); [McGee & Schmidt (1985). Discovery of the Kalman Filter as a Practical Tool for Aerospace and Industry, NASA TM-86847](https://firedoc.nist.gov/article/PHcyXYQBWEcjUZEYXHlV); [NASA (2023). Math Invented for Moon Landing Helps Your Flight Arrive on Time](https://www.nasa.gov/feature/ames/math-invented-for-moon-landing-helps-your-flight-arrive-on-time)

## Chapter 10 CCTV vision: detection, tracking, coordinate conversion

**The problem**: the hospital’s security cameras only give us still images. To get “how many people are queuing at the elevator” and “where that bed is on the map” from them takes three steps: **find them (detection) → recognise the same one again (tracking) → convert to the map (homography)**.

### 10.1 Object detection: YOLO

YOLO (You Only Look Once, Redmon et al., 2016) is a convolutional neural network that “looks once” at an image and outputs boxes for every object. Each output contains the box position (x1, y1, x2, y2), the class (person / bed) and a confidence (0–1).

- **Confidence threshold**: keep only boxes above a value (such as 0.5). A high threshold misses more; a low threshold gives more false alarms.
- **Non-maximum suppression (NMS)**: one person is often boxed several times with overlapping boxes; NMS keeps only the most confident one.
- **“Person” works with a pretrained model** (the public COCO dataset already has a person class). **“Transport bed” must be trained yourself**: collect a few hundred images containing transport beds, draw and label boxes with CVAT or LabelImg, then fine-tune the model.

```python
from ultralytics import YOLO          # note: AGPL-3.0 licence; meet its obligations or obtain an applicable Enterprise licence
import cv2

model = YOLO("yolov8n.pt")            # the smallest pretrained model
frame = cv2.imread("lobby.jpg")
result = model(frame, conf=0.5, classes=[0])[0]   # class 0 = person
boxes = result.boxes.xyxy.tolist()    # [[x1, y1, x2, y2], ...]
```

### 10.2 Counting the queue at the elevator

Draw a polygon “waiting zone” on the image. For each person’s box, take the **midpoint of the bottom edge** (the point at the feet is where the person stands on the floor) and test whether it is inside the polygon:

```python
import numpy as np
zone = np.array([[80, 300], [560, 300], [620, 470], [20, 470]], np.int32)

def count_in_zone(boxes, zone):
    n = 0
    for x1, y1, x2, y2 in boxes:
        foot = ((x1 + x2) / 2, y2)                     # midpoint of the bottom edge
        if cv2.pointPolygonTest(zone, foot, False) >= 0:
            n += 1
    return n
```

One frame every 5 seconds is enough; the count is smoothed with the exponential smoothing of Chapter 5 and fed to the elevator waiting model.

### 10.3 Tracking: SORT = Kalman filter + Hungarian algorithm

Detection only knows “which boxes are in this frame”, not “which box in the last frame is the same bed”. SORT (Bewley et al., 2016) puts the previous chapters together:

1. For each target in the last frame, the **Kalman filter** (Chapter 9) predicts roughly where it is in this frame.
2. The “predicted boxes” and “detected boxes in this frame” form a cost matrix (cost = 1 − IoU, the overlap ratio of two boxes).
3. The **Hungarian algorithm** (Chapter 6) pairs them. Paired boxes are the same target; unpaired ones are new or have left.

ByteTrack (Zhang et al., 2022) builds on this by also pairing low-confidence boxes, so occluded targets are lost less often. In Ultralytics you can call `model.track(frame, tracker="bytetrack.yaml")` directly.

**Frame rate is critical.** IoU pairing assumes a box overlaps its box in the previous frame; at too low a frame rate the overlap can drop to 0 (Cao et al., 2022). For a 2 m bed moving along its long side (checked by calculation):

| Target and frame rate | Movement between frames | Approx. IoU |
| --- | --- | --- |
| Bed at 0.4–0.8 m/s, 2 frames per second | 0.2–0.4 m | 0.67 or more |
| Bed, 1 frame per second | 0.4–0.8 m | 0.43–0.67 |
| Bed, 1 frame every 5 seconds | 2–4 m | 0 |
| Person at about 1.4 m/s (box about 0.5 m wide), 1 frame per second | about 1.4 m | 0 |

So Jindo does two separate things. People are only **counted**, not tracked, at one frame every 5 seconds. Beds are located only when a robot enters the view, at 1–2 frames per second, and paired in map coordinates: each robot’s predicted position is compared with the detected beds by distance, accepting only detections within 3 standard deviations (statistical gating like DeepSORT’s, but with a different dimension and threshold; Wojke et al., 2017).

### 10.4 Homography: converting image coordinates to map coordinates

The camera looks down at an angle, so the far floor is squeezed in the image. The floor is a plane, and a perspective mapping from one plane to another is fully described by a 3 × 3 matrix H (the homography):

```latex
\begin{bmatrix} X' \\ Y' \\ w \end{bmatrix} = H \begin{bmatrix} u \\ v \\ 1 \end{bmatrix}, \qquad X = \frac{X'}{w},\ Y = \frac{Y'}{w}
```

(u, v) are image pixels and (X, Y) are map millimetres. H has 8 unknowns and each pair of corresponding points gives 2 equations, so **at least 4 point pairs are needed**. When installing a camera, stick 4 markers on the floor and measure their map coordinates.

**Example (computed with OpenCV)**: a 4000 × 2000 mm rectangle on the floor, with its corners at these pixel positions:

| Floor marker | Map coordinate (mm) | Image pixel |
| --- | --- | --- |
| Far left | (0, 0) | (100, 400) |
| Far right | (4000, 0) | (540, 400) |
| Near right | (4000, 2000) | (620, 470) |
| Near left | (0, 2000) | (20, 470) |

The midpoint of a bed box’s bottom edge is at pixel (320, 440). It converts to map **(2000, 1290) mm**. Note: pixel 440 is 57% of the way from 400 to 470, but on the floor it is 65% of the way, because each pixel near the top (far away) covers more floor. That is perspective. A simple proportional conversion would be off by about 15 cm.

```python
img = np.float32([[100, 400], [540, 400], [620, 470], [20, 470]])
flo = np.float32([[0, 0], [4000, 0], [4000, 2000], [0, 2000]])
H, _ = cv2.findHomography(img, flo)
foot = np.float32([[[320, 440]]])
print(cv2.perspectiveTransform(foot, H))   # [[[2000. 1290.3]]]
```

### 10.5 How Jindo uses it, and its limits

- **Elevator lobby**: people and beds in the waiting zone → the elevator waiting model (Chapter 5).
- **Corridors**: people in the zone → crowding ρ.
- **Bed position**: converted with the homography plus each camera’s calibrated offset (so the point falls at the bed’s centre), then used as a Kalman “correction”; which bed belongs to which robot is decided by distance to each robot’s predicted position (technical document 9.2).
- **Limits**: in dense crowds people hide each other and are missed; lighting and angle changes affect accuracy; the homography is only correct for “points on the floor”. Compare the model with manual counts to measure its accuracy before relying on it.
- **Privacy**: only numbers and coordinates are kept; no images are stored and no face recognition is done.

### 10.6 Origins and real-world use

**Origin**: a homography describes how one plane projects between two images, and 4 pairs of corresponding points are enough to solve it. The standard reference is Hartley and Zisserman’s *Multiple View Geometry in Computer Vision*. The usual solution follows the “Direct Linear Transformation” (DLT); Abdel-Aziz and Karara proposed DLT for photogrammetry in 1971, which is the method’s historical source, not the invention of the homography. As for tracking, the SORT tracker published by Bewley et al. in 2016 pairs “Kalman-predicted boxes” with detected boxes by intersection over union (IoU), so it works best when the two overlap.

**Real-world use**

- Sports broadcasting (research example): registering a broadcast image onto a standard pitch plane (usually with a homography) is an active research topic, and a step that camera-based offside and player-tracking tools need. The paper cited is a research example, not a description of any official offside system.
- Broadcast augmented reality: the virtual first-down line in American football and virtual advertising on the pitch rely on the same “pitch to image” correspondence.

**Further reading**: [Abdel-Aziz & Karara (1971; reprinted 2015). Direct Linear Transformation](https://doi.org/10.14358/PERS.81.2.103); [Bewley et al. (2016). Simple Online and Realtime Tracking](https://arxiv.org/abs/1602.00763); [Gutiérrez-Pérez & Agudo. PnLCalib: Sports Field Registration via Points and Lines Optimization](https://arxiv.org/abs/2404.08401)

**Supplementary reference**: Hartley, R., & Zisserman, A. (2004). [Multiple View Geometry in Computer Vision (2nd ed.)](https://doi.org/10.1017/CBO9780511811685). Cambridge University Press. (book)

## Chapter 11 Controlled experiments: how to prove “smart dispatch” really is better

**The problem**: the judges will certainly ask: “how much better is your algorithm than a simple method?” Saying it is “smarter” convinces nobody; a **controlled experiment** must produce numbers. This chapter shows how to design a fair, repeatable experiment.

### 11.1 Three kinds of variable

| Variable | Meaning | In this project |
| --- | --- | --- |
| Independent variable (what you change) | The methods you want to compare | Four comparison groups (technical document 6.7): legacy (the old baseline, only to reproduce old results); fair\_reactive (first come first assigned + shortest route; may switch elevator when one is out of service or the wait is too long); fair\_forecast (the same + elevator wait prediction); smart (layered assignment + crowd-aware routes + space-time reservation). All groups share the same safety rules, eligibility rules and visible data; each switch controls one mechanism only |
| Dependent variable (what you measure) | Numbers that show better or worse | Write the primary measures down first (S3: P0 pickup response time and overdue rate; S2: elevator wait and completion time); secondary measures: average completion time, P0 emergency wait, robot waiting/give-way counts, deadlock count, ETA error |
| Controlled variables (kept the same) | Must be identical on both sides | The same map, the same batch of tasks (same appearance times, starts and ends), the same number of robots, the same speeds |

### 11.2 The key to fairness: the same batch of tasks

Generate the task list from a fixed “random seed” so both methods run **exactly the same** tasks. Then any difference can only come from the method itself, not from one run happening to have fewer tasks.

```python
import random, statistics

def make_tasks(seed, n=30):
    rnd = random.Random(seed)              # fixed seed -> the same tasks every time
    nodes = ["S", "A", "B", "C", "D", "T", "X", "Y"]
    tasks = []
    for i in range(n):
        s, t = rnd.sample(nodes, 2)
        tasks.append({"id": i, "from": s, "to": t,
                      "t_appear": rnd.randint(0, 600),
                      "priority": rnd.choice([0, 1, 2, 2, 3, 3, 3])})
    return tasks

results = {"baseline": [], "jindo": []}   # baseline = the fair baseline group of technical document 6.7
for seed in range(30, 60):                 # validation seeds 30–59; 0–29 were used to tune parameters
    tasks = make_tasks(seed)
    results["baseline"].append(simulate(tasks, method="baseline"))
    results["jindo"].append(simulate(tasks, method="jindo"))
# simulate() comes from your own simulator and returns that run's average completion time
```

### 11.3 How to summarise the results

1. **Mean ± standard deviation**: for example “average completion time X ± Y s”. The standard deviation shows how stable the result is.
2. **Median and worst case**: what a hospital fears most is an emergency occasionally waiting a long time, so report the longest P0 wait as well. Give completion time a tracking limit τ (for example 60 minutes): unfinished tasks count as τ, and the unfinished rate is reported separately; with no samples write N/A, not 0. S3 has only one P0 per seed, so look at the distribution “across seeds” and do not compute a p95 within a single seed.
3. **Paired comparison**: both methods ran the same tasks, so subtract run by run to see “how many seconds faster the method was than the baseline”, and count how many of the 30 runs the method won (the “sign test” uses exactly this number; it has the fewest assumptions and suits a student report best).
4. **Significance test (advanced)**: a paired t-test or the Wilcoxon signed-rank test (`scipy.stats.ttest_rel`, `scipy.stats.wilcoxon`). A p-value means: assuming the two methods really have no difference and the test’s assumptions hold, the probability of seeing a difference this large or larger. p < 0.05 only says that probability is small; it does not mean the difference is important or the conclusion is certainly right, and the Wilcoxon test is also affected by the distribution of differences and how zeros and ties are handled. When comparing many settings, keep “exploration” and “validation” seeds separate.
5. **Percentage improvement**: (baseline − method) ÷ baseline × 100%.
6. **ETA accuracy**: mean absolute error MAE = the average over all tasks of |predicted arrival − actual arrival|.

```python
b, j = results["baseline"], results["jindo"]
diff = [x - y for x, y in zip(b, j)]
print("baseline", statistics.mean(b), "±", statistics.stdev(b))
print("method", statistics.mean(j), "±", statistics.stdev(j))
print("improvement", (statistics.mean(b) - statistics.mean(j)) / statistics.mean(b) * 100, "%")
print("runs where the method won", sum(d > 0 for d in diff), "/", len(diff))
from scipy.stats import wilcoxon; print(wilcoxon(b, j))
from scipy.stats import binomtest           # sign test: only "who won", fewest assumptions
n = sum(d != 0 for d in diff)
print("sign test p =", binomtest(sum(d > 0 for d in diff), n).pvalue)
```

### 11.4 Two layers of experiment, reported separately

- **Simulation**: dozens of runs on a computer with the map and virtual robots; large numbers, and you can test 10+ robots and peak hours.
- **Physical**: the POC car on a test floor; few runs (say 5–10 per method), but it shows the system works in the real world.
- **Report the two separately**; never mix them. Also state what the simulator leaves out (for example acceleration, wheel slip, Wi-Fi delay).

### 11.5 Rules of honesty

- Only report numbers you actually produced; for experiments not yet done, write “planned”, never an estimate that looks good.
- If the method is **worse than the baseline** in some cases (for example with very few robots, where computing overhead slows it down), say so and explain why; judges will trust you more.
- Keep the raw data (CSV) and code; a result counts as science only if others can rerun it.

### 11.6 Origins and real-world use

**Origin**: when comparing two methods, much of the noise comes from each situation being different. In 1908 William Gosset, writing as “Student” in *Biometrika*, published “The Probable Error of a Mean” on the error of small-sample means; it developed into Student’s t-test. A paired comparison puts both methods under exactly the same conditions and compares only the difference between them. Using the same random seed in 11.2, so both dispatch methods handle the same day’s requests, is exactly this principle.

**Real-world use**

- Crossover clinical trials: each participant receives both treatments in random order, acting as their own control, and the results are analysed as paired data, for example with a paired t-test.

**Further reading**: [Student (Gosset) (1908). The Probable Error of a Mean](https://www.jstor.org/stable/2331554); [CONSORT 2010 statement: extension to randomised crossover trials (BMJ, 2019)](https://www.bmj.com/content/366/bmj.l4378)

## Exercises

Each student should complete at least three, check the answers with Python, then explain them to the group.

1. **Dijkstra by hand**: on the Chapter 1 example graph, find the shortest path and cost from X to T, writing down the node popped at each step.
2. **A\* heuristic**: if T’s coordinates change to (10, 1), recompute every node’s h and check that it still “never overestimates”.
3. **Weighted A\***: multiply the heuristic by 3 (h × 3) and run A\* again. Are more or fewer nodes popped? Is the route still the shortest? Why?
4. **Crowding cost**: how large must the crowding ρ on edge A–C be (α = 1) before the shortest path changes from S-B-A-C-D-T to S-B-D-T?
5. **Hungarian algorithm**: for the cost matrix \[\[5, 2, 4\], \[3, 6, 1\], \[2, 4, 3\]\], use the greedy method and then `linear_sum_assignment`, and compare the totals.
6. **Deadlock detection**: without NetworkX, write your own depth-first search (DFS) that decides whether the wait-for graph {R1: R2, R2: R3, R3: R1, R4: R1} has a cycle and which robots are on it.
7. **Kalman filter**: in the Chapter 9 example, if the CCTV R becomes 0.04 (as accurate as odometry), what are K and the fused x?
8. **Homography**: using H from Chapter 10, compute the map coordinates of pixels (320, 410) and (320, 460) and see how near and far differ.
9. **Experiment design**: design a controlled experiment for “does the elevator waiting model make the ETA more accurate?”, naming the independent, dependent and controlled variables.
10. **Strict priority**: one robot, P1 ETA 20 s, P4 ETA 10 s. First use the old formula (1 + 3·S̃)·ETA (P1 score 1, P4 score 0.2) to find which order it would assign, then compute with the layered `assign_layer` of 6.4; compare the results and explain the difference.

## References

Classic literature and open-source projects for further reading. Open each link and check it before citing.

**Graphs and shortest paths**

- Dijkstra, E. W. (1959). A note on two problems in connexion with graphs. *Numerische Mathematik*, 1, 269–271.
- Hart, P. E., Nilsson, N. J., & Raphael, B. (1968). A formal basis for the heuristic determination of minimum cost paths. *IEEE Transactions on Systems Science and Cybernetics*, 4(2), 100–107.
- Yen, J. Y. (1971). Finding the K shortest loopless paths in a network. *Management Science*, 17(11), 712–716.
- Red Blob Games — Introduction to A\* (interactive): https://www.redblobgames.com/pathfinding/a-star/introduction.html
- NetworkX documentation (shortest paths): https://networkx.org/documentation/stable/reference/algorithms/shortest\_paths.html

**Assignment and multi-robot paths**

- Kuhn, H. W. (1955). The Hungarian method for the assignment problem. *Naval Research Logistics Quarterly*, 2, 83–97.
- Munkres, J. (1957). [Algorithms for the Assignment and Transportation Problems](https://doi.org/10.1137/0105003). *J. SIAM*, 5(1), 32–38.
- SciPy `linear_sum_assignment`: https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.linear\_sum\_assignment.html
- Silver, D. (2005). Cooperative pathfinding. *AIIDE 2005*. (Cooperative A\* and WHCA\*)
- Sharon, G., Stern, R., Felner, A., & Sturtevant, N. R. (2015). Conflict-based search for optimal multi-agent pathfinding. *Artificial Intelligence*, 219, 40–66.
- Stern, R. et al. (2019). Multi-agent pathfinding: Definitions, variants, and benchmarks. *SoCS 2019*.
- Coffman, E. G., Elphick, M., & Shoshani, A. (1971). System deadlocks. *ACM Computing Surveys*, 3(2), 67–78.
- Open-RMF (open-source multi-robot traffic management framework): https://www.open-rmf.org/

**Estimation and vision**

- Kalman, R. E. (1960). A new approach to linear filtering and prediction problems. *Journal of Basic Engineering*, 82(1), 35–45.
- Welch, G., & Bishop, G. An Introduction to the Kalman Filter (UNC course notes).
- Redmon, J. et al. (2016). You only look once: Unified, real-time object detection. *CVPR 2016*.
- Bewley, A. et al. (2016). Simple online and realtime tracking (SORT). *ICIP 2016*.
- Zhang, Y. et al. (2022). ByteTrack: Multi-object tracking by associating every detection box. *ECCV 2022*.
- Hartley, R., & Zisserman, A. (2004). *Multiple View Geometry in Computer Vision* (2nd ed.), Cambridge University Press. (homography)
- OpenCV documentation `findHomography`: https://docs.opencv.org/4.x/d9/d0c/group\_\_calib3d.html
- Ultralytics YOLO (note the AGPL-3.0 licence): https://docs.ultralytics.com/

**Experiments and statistics**

- SciPy `stats.wilcoxon`, `stats.ttest_rel`, `stats.binomtest` documentation: https://docs.scipy.org/doc/scipy/reference/stats.html

**Added after the technical review (links opened and checked)**

- Phillips, M., & Likhachev, M. (2011). [SIPP: Safe Interval Path Planning for Dynamic Environments](https://www.ri.cmu.edu/publications/sipp-safe-interval-path-planning-for-dynamic-environments). *ICRA 2011*.
- Čáp, M. et al. (2015). [Prioritized Planning Algorithms for Trajectory Coordination of Multiple Mobile Robots](https://pure.tudelft.nl/ws/portalfiles/portal/67074672/07138650.pdf). *IEEE T-ASE*, 12(3), 835–849.
- Winter, S. (2002). [Modeling costs of turns in route planning](https://dx.doi.org/10.1023/A:1020853410145). *GeoInformatica*.
- Gerkey, B. P., & Matarić, M. J. (2004). [A formal analysis and taxonomy of task allocation in multi-robot systems](https://robotics.usc.edu/publications/347). *IJRR*, 23(9).
- Wojke, N. et al. (2017). [Simple Online and Realtime Tracking with a Deep Association Metric (DeepSORT)](https://arxiv.org/abs/1703.07402v1). *ICIP 2017*.
- Cao, J. et al. (2022). [Observation-Centric SORT](https://arxiv.org/pdf/2203.14360).
- [Odometry motion model (York University lecture notes)](https://www.eecs.yorku.ca/course_archive/2017-18/W/4421/lectures/Odometry%20motion%20model.pdf): odometry used as a control input.
- Orda, A., & Rom, R. (1990). [Shortest-Path and Minimum-Delay Algorithms in Networks with Time-Dependent Edge-Length](https://doi.org/10.1145/79147.214078). *Journal of the ACM*, 37(3), 607–625.

**Sources for the real-world cases (cited in each chapter’s “Origins and real-world use”)**

- Legislative Council CB(2)758/12-13(09) (2013). [Accident and emergency services in public hospitals](https://www.legco.gov.hk/yr12-13/chinese/panels/hs/papers/hs0318cb2-758-9-c.pdf) (five-level triage; in Chinese).
- Moy, J. (1998). [RFC 2328: OSPF Version 2](https://www.rfc-editor.org/rfc/rfc2328). IETF.
- Bast, H., Delling, D., Goldberg, A., Müller-Hannemann, M., Pajor, T., Sanders, P., Wagner, D., & Werneck, R. F. (2015). [Route Planning in Transportation Networks](https://arxiv.org/abs/1504.05140). arXiv:1504.05140.
- Winter, S. (2002). [Modeling Costs of Turns in Route Planning](https://doi.org/10.1023/A:1020853410145). *GeoInformatica*, 6(4), 345–361.
- CNN (2017). [Why UPS trucks (almost) never turn left](https://www.cbs58.com/news/why-ups-trucks-almost-never-turn-left) (republished by CBS58).
- Smith, R. S. (2012). [Traffic Analysis based on the Up Peak Round Trip Time method](https://liftescalatorlibrary.org/paper_indexing/papers/00000036.pdf). 2nd Symposium on Lift and Escalator Technologies.
- Barney, G. C. (2003). *Elevator Traffic Handbook: Theory and Practice*. Spon Press. (book)
- Zhou, M., et al. (2019). [Multi-Agent Reinforcement Learning for Order-dispatching via Order-Vehicle Distribution Matching](https://arxiv.org/abs/1910.02591). CIKM 2019.
- Wurman, P. R., D’Andrea, R., & Mountz, M. (2008). [Coordinating Hundreds of Cooperative, Autonomous Vehicles in Warehouses](https://doi.org/10.1609/aimag.v29i1.2082). *AI Magazine*, 29(1), 9.
- Holt, R. C. (1972). [Some Deadlock Properties of Computer Systems](https://doi.org/10.1145/356603.356607). *ACM Computing Surveys*, 4(3), 179–196.
- MySQL Reference Manual. [InnoDB Deadlock Detection](https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlock-detection.html).
- McGee, L. A., & Schmidt, S. F. (1985). [Discovery of the Kalman Filter as a Practical Tool for Aerospace and Industry](https://firedoc.nist.gov/article/PHcyXYQBWEcjUZEYXHlV). NASA TM-86847.
- NASA (2023). [Math Invented for Moon Landing Helps Your Flight Arrive on Time](https://www.nasa.gov/feature/ames/math-invented-for-moon-landing-helps-your-flight-arrive-on-time).
- Abdel-Aziz, Y. I., & Karara, H. M. (1971; reprinted 2015). [Direct Linear Transformation from Comparator Coordinates into Object Space Coordinates in Close-Range Photogrammetry](https://doi.org/10.14358/PERS.81.2.103). *Photogrammetric Engineering & Remote Sensing*, 81(2), 103–107.
- Gutiérrez-Pérez, M., & Agudo, A. [PnLCalib: Sports Field Registration via Points and Lines Optimization](https://arxiv.org/abs/2404.08401). arXiv:2404.08401.
- [CONSORT 2010 statement: extension to randomised crossover trials](https://www.bmj.com/content/366/bmj.l4378). *BMJ*, 366, l4378 (2019).

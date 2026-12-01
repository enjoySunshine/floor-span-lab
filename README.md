# floor-span-lab

A 2D planar geometry module (polygons with straight edges and circular arcs,
point-in-polygon, intersections, boolean operations, relations, ray shooting).

## Guard-room visibility demo

The acceptance room is the 8-vertex counter-clockwise polygon

```
(0,0) (8,0) (8,6) (6,6) (6,2) (2,2) (2,6) (0,6)     area = 32
```

with the station at `(1,1)`. The module computes the directly visible region
(7 CCW vertices, area `24.4`):

```
(0,0) (8,0) (8,2.4) (6,2) (2,2) (2,6) (0,6)
```

where `(8, 2.4)` is the ray from the station grazing the inner corner
`(6, 2)` and hitting the right outer wall `x = 8`.

### Open the page

- **Double-click `index.html`** in the project root. It loads the local
  built bundle `dist/main.umd.js` with a classic `<script>` tag, so it works
  from `file://` with no server and no external geometry library.
- Or serve the workspace with one local static command:

  ```bash
  npm run serve            # node serve.js, then open http://127.0.0.1:8000/index.html
  # or
  python3 -m http.server 8000
  ```

The page draws the room outline (thin black line) and the visibility polygon
(semi-transparent blue fill), marks the station `(1,1)` with a small circle,
`(7,5)` with a red cross (inside the room, outside the fill) and `(7,1)` with
an orange dot (inside the fill), and runs the full numeric acceptance checks
in the side panel. The machine-readable result is exposed as
`window.__VISIBILITY_REPORT__`.

### Visibility API

```js
import Flatten from './index.js';           // or the built dist bundles
const room = Flatten.polygon([[0,0],[8,0],[8,6],[6,6],[6,2],[2,2],[2,6],[0,6]]);
const view = Flatten.visibility_polygon(room, Flatten.point(1,1));
// or: const view = room.visibility(Flatten.point(1,1));
view.area();                        // 24.4
view.contains(Flatten.point(7,5));  // false
view.contains(Flatten.point(7,1));  // true
```

`visibility_polygon(polygon, station)` is an exact angular-event sweep built
on the module's own ray/edge intersections; it returns a new CCW `Polygon`
whose vertices are the true corners of the visible region.

## Development

```bash
npm install
npm test      # mocha + chai, 800+ tests including arc area/intersection/containment regressions
npm run build # rollup -> dist/main.cjs, dist/main.mjs, dist/main.umd.js
```

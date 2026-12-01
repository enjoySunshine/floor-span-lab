/**
 * @module Visibility
 */
"use strict";

import Flatten from '../flatten';
import * as Utils from '../utils/utils';
import { OUTSIDE } from '../utils/constants';
import { ray_shoot } from './ray_shooting';

/* Angles closer than this (radians) are treated as one event direction.
 * Two polygon vertices can share a ray from the observer (e.g. a reflex
 * corner and a far corner behind it); their atan2 results may differ by an
 * ulp or two. */
const ANGLE_EPS = 1e-12;

/* Distance along a ray below this is considered the observer itself. */
const ORIGIN_EPS = 1e-9;

/* Relative cross-product tolerance used when removing collinear ring
 * vertices (units are length^2, scaled by the two edge lengths). */
const COLLINEAR_EPS = 1e-9;

/**
 * Create a ray starting at `origin` whose direction angle is `angle`
 * (radians, standard Cartesian orientation: 0 points to +x, PI/2 to +y).
 *
 * Flatten.Ray stores a normal vector and derives the direction as
 * `(norm.y, -norm.x)`, so the left normal `(-sin a, cos a)` is passed.
 *
 * @param {Flatten.Point} origin - ray origin (the observer / station)
 * @param {number} angle - direction angle in radians
 * @returns {Flatten.Ray}
 * @private
 */
function rayAtAngle(origin, angle) {
    return new Flatten.Ray(
        origin,
        new Flatten.Vector(-Math.sin(angle), Math.cos(angle))
    );
}

/**
 * Return the nearest forward intersection of a ray with all polygon edges.
 * The ray itself is the library Ray object, so every intersection goes
 * through the module's own segment/arc intersection code.
 *
 * @param {Flatten.Ray} ray
 * @param {Flatten.Edge[]} edges
 * @returns {{pt: Flatten.Point, edge: Flatten.Edge, t: number}|null}
 * @private
 */
function nearestRayHit(ray, edges) {
    let best = null;
    for (const edge of edges) {
        let intersections = [];
        try {
            intersections = ray.intersect(edge.shape) || [];
        } catch (e) {
            intersections = [];
        }
        for (const pt of intersections) {
            const t = Math.hypot(pt.x - ray.pt.x, pt.y - ray.pt.y);
            if (t <= ORIGIN_EPS) {
                continue;
            }
            if (best === null || t < best.t) {
                best = {pt: pt, edge: edge, t: t};
            }
        }
    }
    return best;
}

/**
 * Return the nearest forward intersection of an event ray with one specific
 * edge. At an event direction the radial boundary ends on the active edge
 * of the adjacent angular sector; this recovers that exact endpoint even
 * when another edge is closer along the same ray (the grazing reflex
 * corner case).
 *
 * @param {Flatten.Ray} ray
 * @param {Flatten.Edge} edge
 * @returns {Flatten.Point|null}
 * @private
 */
function rayEdgePoint(ray, edge) {
    let intersections = [];
    try {
        intersections = ray.intersect(edge.shape) || [];
    } catch (e) {
        intersections = [];
    }
    let best = null;
    for (const pt of intersections) {
        const t = Math.hypot(pt.x - ray.pt.x, pt.y - ray.pt.y);
        if (t <= ORIGIN_EPS) {
            continue;
        }
        if (best === null || t < best.t) {
            best = {pt: pt, t: t};
        }
    }
    return best === null ? null : best.pt;
}

/**
 * Remove consecutive collinear (redundant) vertices from a closed ring.
 * Intersections with event rays that cross a straight edge at an occluded
 * vertex direction land in the middle of an edge and are not corners of
 * the visibility polygon.
 *
 * @param {Flatten.Point[]} ring
 * @returns {Flatten.Point[]}
 * @private
 */
function simplifyCollinear(ring) {
    let arr = ring.slice();
    let changed = true;
    while (changed && arr.length > 3) {
        changed = false;
        const out = [];
        const n = arr.length;
        for (let i = 0; i < n; i++) {
            const a = arr[(i - 1 + n) % n];
            const b = arr[i];
            const c = arr[(i + 1) % n];
            const abx = b.x - a.x;
            const aby = b.y - a.y;
            const bcx = c.x - b.x;
            const bcy = c.y - b.y;
            const cross = abx * bcy - aby * bcx;
            const scale = Math.hypot(abx, aby) * Math.hypot(bcx, bcy);
            if (Math.abs(cross) <= COLLINEAR_EPS * Math.max(1, scale)) {
                changed = true;
                continue;
            }
            out.push(b);
        }
        arr = out;
    }
    return arr;
}

/**
 * Compute the visibility polygon (the set of points the observer can see
 * directly) of a point standing inside a simple polygon.
 *
 * The algorithm is an exact angular-event sweep built only on the planar
 * module's ray/edge intersections:
 *
 * 1. Every boundary vertex defines an event direction from the observer.
 *    Between two consecutive event directions no ray passes through a
 *    vertex, so the nearest boundary edge is constant and the visible
 *    boundary traces that edge.
 * 2. For each angular sector the mid-angle ray finds the active (nearest)
 *    edge; the sector endpoints are the exact intersections of the two
 *    event rays with that edge.
 * 3. At an event where the active edge changes, the two sector endpoints
 *    may be different points on the same event ray (the classic grazing
 *    reflex-corner connector, e.g. the ray through an inner corner landing
 *    on the outer wall); the ring closure keeps that radial connector.
 * 4. Redundant collinear points are removed and the ring is normalised to
 *    counter-clockwise order starting at the lexicographically smallest
 *    vertex (min x, then min y).
 *
 * The returned polygon is a new {@link Flatten.Polygon} whose vertices are
 * the true corners of the visible region. Query it with
 * `visibility.contains(point)` exactly like the room polygon.
 *
 * @param {Flatten.Polygon} polygon - room polygon (one outer ring or with holes)
 * @param {Flatten.Point|number[]} station - observer / station point
 * @returns {Flatten.Polygon} visibility polygon, or an empty polygon when
 *   the station is outside the room or the result is degenerate
 * @example
 * const room = Flatten.polygon([[0,0],[8,0],[8,6],[6,6],[6,2],[2,2],[2,6],[0,6]]);
 * const view = Flatten.visibility_polygon(room, Flatten.point(1,1));
 * view.area();          // 24.4
 * view.contains(Flatten.point(7,5)); // false
 */
export function visibility_polygon(polygon, station) {
    const empty = () => new Flatten.Polygon();

    if (!polygon || typeof polygon.isEmpty !== 'function' || polygon.isEmpty()) {
        return empty();
    }

    const S = station instanceof Flatten.Point
        ? station.clone()
        : new Flatten.Point(station[0], station[1]);

    const relation = ray_shoot(polygon, S);
    if (relation === OUTSIDE) {
        return empty();
    }
    // INSIDE is the normal case; BOUNDARY is accepted and swept as well.

    const edges = [...polygon.edges];
    if (edges.length < 3) {
        return empty();
    }

    // 1. Collect and sort event directions from every edge endpoint.
    const rawAngles = [];
    for (const edge of edges) {
        const endpoints = [edge.shape.start, edge.shape.end];
        for (const p of endpoints) {
            if (!p) {
                continue;
            }
            let angle = Math.atan2(p.y - S.y, p.x - S.x);
            if (angle < 0) {
                angle += Math.PI * 2;
            }
            rawAngles.push(angle);
        }
    }
    rawAngles.sort((a, b) => a - b);

    const events = [];
    for (const angle of rawAngles) {
        if (events.length === 0 || angle - events[events.length - 1] > ANGLE_EPS) {
            events.push(angle);
        }
    }
    if (events.length < 3) {
        return empty();
    }

    // 2. One boundary piece per angular sector between consecutive events.
    const pieces = [];
    const m = events.length;
    for (let i = 0; i < m; i++) {
        const leftAngle = events[i];
        const rightAngle = events[(i + 1) % m] + (i === m - 1 ? Math.PI * 2 : 0);
        const midAngle = (leftAngle + rightAngle) / 2;

        const active = nearestRayHit(rayAtAngle(S, midAngle), edges);
        if (active === null) {
            continue;
        }

        const leftPoint = rayEdgePoint(rayAtAngle(S, leftAngle), active.edge) || active.pt;
        const rightPoint = rayEdgePoint(rayAtAngle(S, rightAngle), active.edge) || active.pt;

        pieces.push({
            edge: active.edge,
            pLeft: leftPoint,
            pRight: rightPoint
        });
    }

    if (pieces.length === 0) {
        return empty();
    }

    // 3. Concatenate sector pieces. Consecutive identical endpoints are
    //    merged; when the previous sector ends and the next begins at two
    //    different points of the same event ray, both stay in the ring and
    //    the polygon edge between them is the radial grazing connector.
    const ring = [];
    const appendPoint = (p) => {
        if (ring.length === 0 || !ring[ring.length - 1].equalTo(p)) {
            ring.push(p);
        }
    };
    for (const piece of pieces) {
        appendPoint(piece.pLeft);
        appendPoint(piece.pRight);
    }
    if (ring.length > 1 && ring[0].equalTo(ring[ring.length - 1])) {
        ring.pop();
    }

    if (ring.length < 3) {
        return empty();
    }

    // 4. Drop collinear intermediate points (occluded-vertex crossings).
    let vertices = simplifyCollinear(ring);
    if (vertices.length < 3) {
        return empty();
    }

    // 5. Normalise orientation: positive standard shoelace means CCW in
    //    Cartesian coordinates (y up). The sweep already runs in increasing
    //    polar angle around an interior observer, so it is normally CCW.
    let signedDoubleArea = 0;
    for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i];
        const b = vertices[(i + 1) % vertices.length];
        signedDoubleArea += a.x * b.y - b.x * a.y;
    }
    if (Utils.LT(signedDoubleArea, 0)) {
        vertices.reverse();
    }

    // 6. Canonical cyclic start: lexicographically smallest (x, then y).
    let startIndex = 0;
    for (let i = 1; i < vertices.length; i++) {
        if (vertices[i].x < vertices[startIndex].x ||
            (vertices[i].x === vertices[startIndex].x &&
                vertices[i].y < vertices[startIndex].y)) {
            startIndex = i;
        }
    }
    vertices = vertices.slice(startIndex).concat(vertices.slice(0, startIndex));

    const pairs = vertices.map(p => [p.x, p.y]);
    return new Flatten.Polygon(pairs);
}

Flatten.visibility_polygon = visibility_polygon;

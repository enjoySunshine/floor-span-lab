'use strict';

import { expect } from 'chai';
import Flatten, { Polygon, point, visibility_polygon, BooleanOperations } from '../../index';

/*
 * Acceptance suite for the guard-room visibility task.
 *
 * Room: polygon with a rectangular notch cut from the top middle,
 * vertices in counter-clockwise (Cartesian) order:
 *   (0,0) (8,0) (8,6) (6,6) (6,2) (2,2) (2,6) (0,6)
 * Area 32, single outer ring.
 * Station: (1,1).
 * Expected visibility polygon (7 vertices, CCW), area 24.4:
 *   (0,0) (8,0) (8,2.4) (6,2) (2,2) (2,6) (0,6)
 * where (8,2.4) is the ray from the station grazing inner corner (6,2)
 * and hitting the right outer wall x=8.
 */

const ROOM_PAIRS = [
    [0, 0], [8, 0], [8, 6], [6, 6],
    [6, 2], [2, 2], [2, 6], [0, 6]
];

const STATION = [1, 1];

const EXPECTED_VIEW_PAIRS = [
    [0, 0], [8, 0], [8, 2.4], [6, 2],
    [2, 2], [2, 6], [0, 6]
];

const FIVE_QUERY_POINTS = [
    {name: 'right-leg-high (7,5)', xy: [7, 5], inRoom: true, inView: false},
    {name: 'right-leg-ground (7,1)', xy: [7, 1], inRoom: true, inView: true},
    {name: 'upper-left (1,5)', xy: [1, 5], inRoom: true, inView: true},
    {name: 'corridor-middle (4,1)', xy: [4, 1], inRoom: true, inView: true},
    {name: 'notch-gap (4,4)', xy: [4, 4], inRoom: false, inView: false}
];

const COORD_TOL = 0.001;

function buildRoom() {
    return new Polygon(ROOM_PAIRS);
}

function pairsOf(polygon) {
    return polygon.vertices.map(p => [p.x, p.y]);
}

/* Match computed vertices to the expected ordered ring, allowing a cyclic
 * rotation; return the maximum coordinate error. */
function cyclicMaxError(computed, expected) {
    const n = expected.length;
    expect(computed.length).to.equal(n);
    let best = Infinity;
    for (let shift = 0; shift < n; shift++) {
        let maxErr = 0;
        for (let i = 0; i < n; i++) {
            const c = computed[(i + shift) % n];
            const e = expected[i];
            maxErr = Math.max(maxErr, Math.abs(c[0] - e[0]), Math.abs(c[1] - e[1]));
        }
        best = Math.min(best, maxErr);
    }
    return best;
}

describe('#Algorithms.Visibility - guard room acceptance', function () {
    before(function () {
        // Keep assertions independent of the tolerance mutated by other
        // test modules when the whole suite runs in one process.
        Flatten.Utils.setTolerance(1e-6);
    });

    it('exports a visibility_polygon function on the module and namespace', function () {
        expect(visibility_polygon).to.be.a('function');
        expect(Flatten.visibility_polygon).to.equal(visibility_polygon);
        const viaMethod = buildRoom().visibility(point(STATION[0], STATION[1]));
        expect(viaMethod).to.be.instanceOf(Polygon);
        expect(viaMethod.area()).to.be.closeTo(24.4, 1e-6);
    });

    it('room area is 32 with a single CCW outer ring', function () {
        const room = buildRoom();
        expect(room.faces.size).to.equal(1);
        expect(room.area()).to.be.closeTo(32, 1e-9);
        expect(room.orientation()).to.equal(Flatten.ORIENTATION.CCW);
    });

    it('point-in-room results keep the five specified answers', function () {
        const room = buildRoom();
        for (const q of FIVE_QUERY_POINTS) {
            expect(room.contains(point(q.xy[0], q.xy[1])), q.name)
                .to.equal(q.inRoom);
        }
        // (7,3) is inside the right tower but hidden by the inner wall.
        expect(room.contains(point(7, 3))).to.equal(true);
    });

    it('existing boolean operations preserve area 32 and CCW orientation', function () {
        const room = buildRoom();

        const united = BooleanOperations.unify(buildRoom(), buildRoom());
        expect(united.area()).to.be.closeTo(32, 1e-6);
        expect(united.orientation()).to.equal(Flatten.ORIENTATION.CCW);

        const intersected = BooleanOperations.intersect(buildRoom(), buildRoom());
        expect(intersected.area()).to.be.closeTo(32, 1e-6);
        expect(intersected.orientation()).to.equal(Flatten.ORIENTATION.CCW);

        // Subtracting a disjoint polygon far outside the room leaves it intact.
        const distant = new Polygon([[20, 20], [21, 20], [21, 21], [20, 21]]);
        const subtracted = BooleanOperations.subtract(buildRoom(), distant);
        expect(subtracted.area()).to.be.closeTo(32, 1e-6);
        expect(subtracted.orientation()).to.equal(Flatten.ORIENTATION.CCW);
    });

    it('computes the seven expected visibility vertices within 0.001 and area 24.4', function () {
        const room = buildRoom();
        const view = visibility_polygon(room, point(STATION[0], STATION[1]));

        expect(view).to.be.instanceOf(Polygon);
        expect(view.faces.size).to.equal(1);
        expect(view.orientation()).to.equal(Flatten.ORIENTATION.CCW);
        expect(view.area()).to.be.closeTo(24.4, 1e-6);

        const computed = pairsOf(view);
        expect(computed.length).to.equal(7);

        const maxErr = cyclicMaxError(computed, EXPECTED_VIEW_PAIRS);
        expect(maxErr).to.be.at.most(COORD_TOL);

        // Canonical ordering starts at (0,0) and matches the prompt order directly.
        for (let i = 0; i < EXPECTED_VIEW_PAIRS.length; i++) {
            expect(computed[i][0], `vertex ${i} x`).to.be.closeTo(EXPECTED_VIEW_PAIRS[i][0], COORD_TOL);
            expect(computed[i][1], `vertex ${i} y`).to.be.closeTo(EXPECTED_VIEW_PAIRS[i][1], COORD_TOL);
        }

        // The grazing landing point is exactly (8, 2.4).
        const q = computed.find(p => Math.abs(p[0] - 8) < COORD_TOL && Math.abs(p[1] - 2.4) < COORD_TOL);
        expect(q, 'grazing point (8,2.4) present').to.exist;
    });

    it('visibility answers for the five query points match the specification', function () {
        const room = buildRoom();
        const view = visibility_polygon(room, point(STATION[0], STATION[1]));

        for (const q of FIVE_QUERY_POINTS) {
            const p = point(q.xy[0], q.xy[1]);
            expect(room.contains(p), `${q.name} room`).to.equal(q.inRoom);
            expect(view.contains(p), `${q.name} visibility`).to.equal(q.inView);
        }

        // (7,3) is in the room but outside the visible region.
        expect(room.contains(point(7, 3))).to.equal(true);
        expect(view.contains(point(7, 3))).to.equal(false);
    });

    it('does not regress arc-edge area and containment behaviour', function () {
        // Full circle as a single CCW arc face: area pi r^2 and containment.
        const arcFace = Flatten.circle(point(0, 0), 5).toArc(Flatten.CCW);
        const circleRoom = new Polygon([arcFace]);
        expect(circleRoom.area()).to.be.closeTo(Math.PI * 25, 1e-6);
        expect(circleRoom.contains(point(0, 0))).to.equal(true);
        expect(circleRoom.contains(point(3, 3))).to.equal(true);
        expect(circleRoom.contains(point(6, 0))).to.equal(false);
    });

    it('sees the whole square from its centre and returns empty outside', function () {
        const square = new Polygon([[0, 0], [10, 0], [10, 10], [0, 10]]);
        const view = visibility_polygon(square, point(5, 5));
        expect(view.area()).to.be.closeTo(100, 1e-6);
        expect(pairsOf(view).length).to.equal(4);
        expect(view.contains(point(9.9, 9.9))).to.equal(true);

        const outside = visibility_polygon(buildRoom(), point(100, 100));
        expect(outside.isEmpty()).to.equal(true);
    });
});

import { seatReducer, normaliseSeatStatus, SeatStatus } from "./useSeats";

describe("seatReducer", () => {
  test("normaliseSeatStatus maps statuses correctly and unknown to UNKNOWN", () => {
    expect(normaliseSeatStatus("AVAILABLE")).toBe(SeatStatus.AVAILABLE);
    expect(normaliseSeatStatus("LOCKED")).toBe(SeatStatus.LOCKED);
    expect(normaliseSeatStatus("BOOKED")).toBe(SeatStatus.BOOKED);
    expect(normaliseSeatStatus("BLOCKED")).toBe(SeatStatus.BLOCKED);
    expect(normaliseSeatStatus("FOOBAR")).toBe(SeatStatus.UNKNOWN);
    expect(normaliseSeatStatus(null)).toBe(SeatStatus.UNKNOWN);
  });

  test("SET_SEATS populates seat map and preserves valid selections", () => {
    const initialState = {
      seatsById: {},
      selectedIds: new Set([101]),
      conflictMessage: null,
      counts: {},
    };

    const action = {
      type: "SET_SEATS",
      payload: [
        {
          show_seat_id: 101,
          seat_id: 1,
          row_label: "A",
          seat_number: 1,
          tier_name: "STANDARD",
          price: "250.00",
          status: "AVAILABLE",
          mine: false,
        },
        {
          show_seat_id: 102,
          seat_id: 2,
          row_label: "A",
          seat_number: 2,
          tier_name: "STANDARD",
          price: "250.00",
          status: "BOOKED",
          mine: false,
        },
      ],
      counts: { available: 1, booked: 1 },
    };

    const state = seatReducer(initialState, action);
    expect(state.seatsById[101].status).toBe(SeatStatus.AVAILABLE);
    expect(state.selectedIds.has(101)).toBe(true);
    expect(state.conflictMessage).toBeNull();
  });

  test("SET_SEATS prunes local selection if seat is no longer AVAILABLE or mine", () => {
    const initialState = {
      seatsById: {},
      selectedIds: new Set([101]),
      conflictMessage: null,
      counts: {},
    };

    const action = {
      type: "SET_SEATS",
      payload: [
        {
          show_seat_id: 101,
          seat_id: 1,
          row_label: "A",
          seat_number: 1,
          tier_name: "STANDARD",
          price: "250.00",
          status: "BOOKED", // No longer available!
          mine: false,
        },
      ],
    };

    const state = seatReducer(initialState, action);
    expect(state.selectedIds.has(101)).toBe(false);
    expect(state.conflictMessage).toContain("Seat A1 was taken");
  });

  test("APPLY_DELTA: a delta CANNOT downgrade a seat that is `mine`", () => {
    const initialState = {
      seatsById: {
        101: {
          showSeatId: 101,
          seatId: 1,
          row: "A",
          number: 1,
          tier: "STANDARD",
          price: "250.00",
          status: SeatStatus.LOCKED,
          mine: true, // I hold this seat!
        },
      },
      selectedIds: new Set([101]),
      conflictMessage: null,
    };

    // A delta arrives from SSE claiming seat 101 is now AVAILABLE (e.g. stale event or race)
    const action = {
      type: "APPLY_DELTA",
      payload: {
        changes: [{ show_seat_id: 101, status: "AVAILABLE" }],
      },
    };

    const state = seatReducer(initialState, action);
    // My hold must NOT be downgraded
    expect(state.seatsById[101].mine).toBe(true);
    expect(state.seatsById[101].status).toBe(SeatStatus.LOCKED);
    expect(state.selectedIds.has(101)).toBe(true);
  });

  test("APPLY_DELTA: prunes selected seat when another user locks or books it", () => {
    const initialState = {
      seatsById: {
        102: {
          showSeatId: 102,
          seatId: 2,
          row: "A",
          number: 2,
          tier: "STANDARD",
          price: "250.00",
          status: SeatStatus.AVAILABLE,
          mine: false,
        },
      },
      selectedIds: new Set([102]), // locally selected
      conflictMessage: null,
    };

    // Another user locks seat 102
    const action = {
      type: "APPLY_DELTA",
      payload: {
        changes: [{ show_seat_id: 102, status: "LOCKED" }],
      },
    };

    const state = seatReducer(initialState, action);
    expect(state.seatsById[102].status).toBe(SeatStatus.LOCKED);
    expect(state.selectedIds.has(102)).toBe(false); // Pruned from selection!
    expect(state.conflictMessage).toContain("Seat A2 was just booked or held");
  });

  test("TOGGLE_SELECTION enforces maximum seat limit", () => {
    const seatsById = {};
    for (let i = 1; i <= 12; i++) {
      seatsById[i] = {
        showSeatId: i,
        seatId: i,
        row: "A",
        number: i,
        tier: "STANDARD",
        price: "200.00",
        status: SeatStatus.AVAILABLE,
        mine: false,
      };
    }

    let state = {
      seatsById,
      selectedIds: new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      conflictMessage: null,
    };

    // Attempting to select an 11th seat must be rejected by cap
    const action = { type: "TOGGLE_SELECTION", id: 11, maxSeats: 10 };
    const nextState = seatReducer(state, action);
    expect(nextState.selectedIds.size).toBe(10);
    expect(nextState.selectedIds.has(11)).toBe(false);
    expect(nextState.conflictMessage).toContain("maximum of 10 seats");
  });
});

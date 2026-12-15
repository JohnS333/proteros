# Proteros
Use of custom Advanced Eisenhower Matrix to prioritize tasks and foci on Urgency, Importance, and Various other factors


The whole ideas is that each quadrant has a set of coordinates 50x50 that denote where EXACTLY on the urgency scale and Importance scale the task lies. 

## Urgency Y coordinates and due dates

Each board cell has 50 Y positions, from `0` at the top to `49` at the bottom. All three importance columns share the same timeline. The urgent-row guides mark the following windows.

| Y range | Urgency window | Due-date rule |
| --- | --- | --- |
| `0-10` | Within one day | The Y position is converted to an hour in the next 24 hours. |
| `10-20` | One day to one week | The due date is midnight, with the position mapped across days 1 through 7. |
| `20-30` | One to two weeks | The due date is midnight, with the position mapped across days 7 through 14. |
| `30-40` | Two to three weeks | The due date is midnight, with the position mapped across days 14 through 21. |
| `40-49` | Three weeks to one month | The due date is midnight, with the position mapped across days 21 through 30. |

The Not urgent row spans 31 to 150 calendar days. Its guides mark 2, 3, 4, and 5 months using 30-day months.

Double-clicking a cell pre-fills the due date based on the row and Y position. Dragging a task vertically or changing its urgency in the editor recalculates the due date. These generated dates use hour-level precision for the first day and local midnight for later deadlines. Moving a task horizontally at the same Y position preserves its due date.

The dashboard derives each task's displayed row and Y position from its due date every minute and when a date is edited. A task enters the Urgent row when its due date is within 30 calendar days. Overdue tasks appear at the top of the board, and tasks due beyond five months appear at the bottom. The due date is stored as an ISO timestamp. Existing dates are preserved. Tasks loaded or imported without a valid date receive one based on their saved row and Y position.

## Top-left ellipse guides

The Urgent × Must do cell has eight elliptical guide lines layered over its matrix texture. The guides share the bottom-right corner `(50, 50)` as their center in the 50-unit drawing space. Each ellipse has a horizontal radius 1.5 times its vertical radius. The vertical radii are `10, 15, 20, 29, 37, 43, 50, 55`, chosen to approximate the texture’s band edges. Each guide follows `((x - 50) / rx)^2 + ((y - 50) / ry)^2 = 1` and is clipped to the cell.

The Task completion order uses those same eight guides as boundaries for nine priority bands in this cell. A task on a guide belongs to the band outside that guide. Outer bands come first. Within a band, tasks farther from its inner guide come first, with distance measured along the ray from the bottom-right corner through the task. In the innermost band, distance is measured from the corner itself. Creation time breaks ties, with older tasks first. The ranking uses the current due-date-derived Y coordinate and refreshes every minute.

## Frontend data flow

The application keeps task records in React state, derives the matrix and priority views from those records, and persists the state to browser `localStorage`.

To complete a task, check **Completed** in **Edit task** and select **Update task**. The matrix and **Task completion order** show only open tasks. The **Completed tasks** section below the matrix shows completion dates, newest first. Select a completed task to edit it or clear the checkbox and save to reopen it.

Each task stores `completedAt` as an ISO timestamp or `null` when open. A missing or invalid completion timestamp is treated as `null` when loading saved tasks or importing JSON. The existing JSON export includes both open and completed tasks in the same `tasks` array.

```mermaid
flowchart LR
    subgraph UI[Frontend UI]
        Capture[Task capture and edit modal]
        Matrix[Advanced Eisenhower Matrix]
        MatrixActions[Double-click, drag, edit, or delete]
        Completion[Task completion order]
        Import[Import JSON button]
        Export[Export JSON button]
        ImportFile[Selected JSON file]
    end

    subgraph Model[Task data model]
        Task[Task record]
        Fields[Task fields include id, title, notes, dueDate, row, column, x, y, color, createdAt, and completedAt]
        State[React tasks state]
        Derived[Derived coordinates and priority order]
    end

    subgraph Storage[Browser storage]
        LocalStorage[localStorage key: proteros.eisenhowerDashboard.v1]
        JSONExport[proteros-tasks.json]
    end

    Capture -->|Create or update values| Task
    MatrixActions -->|Update task fields or coordinates| Task
    Task --> Fields
    Fields --> State
    LocalStorage -->|JSON.parse on app startup| State
    State -->|JSON.stringify after every state change| LocalStorage
    State --> Derived
    Derived -->|Urgency, importance, and due-date calculations| Matrix
    Derived -->|Sorted completion bands and sections| Completion
    State --> Export
    Export -->|JSON blob: version 1 and tasks| JSONExport
    Import --> ImportFile
    ImportFile -->|Parse and normalize task records| State
    State -->|Validated tasks replace existing React state| Derived
```

The export format is an object containing `version: 1` and the current `tasks` array. Import accepts that export format or a top-level task array. It validates and normalizes task records, replaces the React task state with valid tasks, and lets the existing `useEffect` persist the replacement to `localStorage`.

## Contributing

The website's **Contribute** footer link opens the project repository. [Proteros on GitHub](https://github.com/JohnS333/proteros)




# DEVELOPMENT - React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.


FAQ:
What happens to the user's existing data when we update the data model for tasks (the json structure)?

Existing task data is stored in the browser’s localStorage under proteros.eisenhowerDashboard.v1 (App.jsx:4).

When the task model changes:

Existing JSON records use the same schema. Records missing a valid due date are assigned one when loaded.
Missing fields generally use UI fallbacks—for example, default coordinates, notes, or color when editing/displaying tasks.
Updated tasks retain their existing fields and receive the new values when edited (App.jsx:307).
If the storage key or data format is deliberately changed, old data will no longer be loaded automatically.
If stored JSON is malformed, the app treats it as an empty task list and then overwrites storage, which can discard the unreadable data (App.jsx:188).
Users can manually preserve their data using the JSON export feature (App.jsx:430).
So, there is currently no formal migration strategy; compatible old records remain, but incompatible schema changes could require adding migration logic.

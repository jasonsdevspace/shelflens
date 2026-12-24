/**
 * The shapes of Jasonby's logo, as HTML: the tile, the J with its cut and the name. The build writes
 * them into the page, and the page's script reads them back from there, so nothing the script loads
 * imports this and a visitor downloads them once.
 */
export const jasonbyShapes =
    '<rect width="32" height="32" rx="7" fill="#FFC82E" /><path d="M19 4.5H25.5V12.5L19 15.75ZM6.5 17H13V18A3 3 0 0 0 19 18L25.5 14.75V18A9.5 9.5 0 0 1 6.5 18Z" fill="#171812" /><path class="jasonby-name" fill-rule="evenodd" d="M48.2 9H50.8V18.6A4.4 4.4 0 0 1 42 18.6V18H44.6V18.6A1.8 1.8 0 0 0 48.2 18.6ZM55.8 9H59L63 23H60.2L59.4 20H55.4L54.6 23H51.8ZM57.4 12.9L56.1 17.6H58.7ZM73.2 13.15A4.15 4.15 0 0 0 69.05 9H68.15A4.15 4.15 0 0 0 68.15 17.3H69.05A1.55 1.55 0 0 1 69.05 20.4H68.15A1.55 1.55 0 0 1 66.6 18.85H64A4.15 4.15 0 0 0 68.15 23H69.05A4.15 4.15 0 0 0 69.05 14.7H68.15A1.55 1.55 0 0 1 68.15 11.6H69.05A1.55 1.55 0 0 1 70.6 13.15ZM80.1 9A5.2 5.2 0 0 1 85.3 14.2V17.8A5.2 5.2 0 0 1 74.9 17.8V14.2A5.2 5.2 0 0 1 80.1 9ZM80.1 11.6A2.6 2.6 0 0 0 77.5 14.2V17.8A2.6 2.6 0 0 0 82.7 17.8V14.2A2.6 2.6 0 0 0 80.1 11.6ZM87.4 9H90.3L94.8 17.8V9H97.4V23H94.5L90 14.2V23H87.4ZM100.3 9H105.7A3.7 3.7 0 0 1 108 15.6A4 4 0 0 1 105.9 23H100.3ZM102.9 11.4V14.2H105.4A1.4 1.4 0 0 0 105.4 11.4ZM102.9 16.6V20.6H105.6A2 2 0 0 0 105.6 16.6ZM111.1 9H114L116.6 14.7L119.2 9H122.1L117.9 17.6V23H115.3V17.6Z" />';

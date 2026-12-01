# Weather

Live current conditions, an hourly chart and a multi-day strip. Data comes from [Open-Meteo](https://open-meteo.com/); icons are vendored as local classic JavaScript.

## Install

Copy this folder to `<vault>/<your Janus folder>/widgets/weather/`. Then use:

````markdown
```janus
weather
city: Gent
latitude: 51.05
longitude: 3.72
min-height: 33rem
```
````

The widget reads and writes the note's frontmatter and can update its block config. It requests the three Open-Meteo/IP endpoints listed in `widget.json`; no other network hosts are used.

`min-height` is optional; Janus measures the rendered height and reuses it on the next load. Set it when the first frame must hold the full height.

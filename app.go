package main

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

type App struct {
	ctx context.Context
	db  *DB
}

type Project struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type Segment struct {
	Direction string `json:"direction"`
	Length    string `json:"length"`
}

type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type PerimeterResult struct {
	Points []Point `json:"points"`
	Closed bool    `json:"closed"`
	Error  string  `json:"error"`
}

func NewApp(db *DB) *App {
	return &App{db: db}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

func directionToAngle(dir string) (float64, bool) {
	angles := map[string]float64{
		"N":   90,
		"NNE": 67.5,
		"NE":  45,
		"ENE": 22.5,
		"E":   0,
		"ESE": -22.5,
		"SE":  -45,
		"SSE": -67.5,
		"S":   -90,
		"SSW": -112.5,
		"SW":  -135,
		"WSW": -157.5,
		"W":   180,
		"WNW": 157.5,
		"NW":  135,
		"NNW": 112.5,
	}
	angle, ok := angles[dir]
	return angle, ok
}

var feetInchesRe = regexp.MustCompile(`^\s*(\d+(?:\.\d+)?)\s*'\s*(.*)$`)
var fractionRe = regexp.MustCompile(`^\s*(?:(\d+)\s+)?(\d+)\s*/\s*(\d+)\s*"?\s*$`)

func parseImperial(s string) (float64, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return 0, fmt.Errorf("empty measurement")
	}

	if m := feetInchesRe.FindStringSubmatch(s); m != nil {
		feet, err := strconv.ParseFloat(m[1], 64)
		if err != nil {
			return 0, fmt.Errorf("invalid feet: %s", m[1])
		}
		inchStr := strings.TrimSpace(m[2])
		if inchStr == "" {
			return feet * 12, nil
		}
		inches, err := parseInchPart(inchStr)
		if err != nil {
			return 0, err
		}
		return feet*12 + inches, nil
	}

	cleaned := strings.TrimRight(s, "\" ")
	if fm := fractionRe.FindStringSubmatch(cleaned + "\""); fm != nil {
		return parseFractionMatch(fm)
	}
	if fm := fractionRe.FindStringSubmatch(s); fm != nil {
		return parseFractionMatch(fm)
	}

	cleaned = strings.TrimRight(s, "\"' ")
	val, err := strconv.ParseFloat(cleaned, 64)
	if err != nil {
		return 0, fmt.Errorf("cannot parse '%s'", s)
	}
	return val, nil
}

func parseInchPart(s string) (float64, error) {
	s = strings.TrimRight(strings.TrimSpace(s), "\" ")
	if fm := fractionRe.FindStringSubmatch(s + "\""); fm != nil {
		return parseFractionMatch(fm)
	}
	val, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, fmt.Errorf("invalid inches: %s", s)
	}
	return val, nil
}

func parseFractionMatch(fm []string) (float64, error) {
	num, err := strconv.ParseFloat(fm[2], 64)
	if err != nil {
		return 0, fmt.Errorf("invalid numerator")
	}
	den, err := strconv.ParseFloat(fm[3], 64)
	if err != nil || den == 0 {
		return 0, fmt.Errorf("invalid denominator")
	}
	result := num / den
	if fm[1] != "" {
		whole, err := strconv.ParseFloat(fm[1], 64)
		if err != nil {
			return 0, fmt.Errorf("invalid whole number")
		}
		result += whole
	}
	return result, nil
}

func (a *App) CalculatePerimeter(segments []Segment) PerimeterResult {
	if len(segments) == 0 {
		return PerimeterResult{Error: "No segments provided"}
	}

	points := []Point{{X: 0, Y: 0}}

	for i, seg := range segments {
		angle, ok := directionToAngle(seg.Direction)
		if !ok {
			return PerimeterResult{
				Error: fmt.Sprintf("Invalid direction '%s' at segment %d", seg.Direction, i+1),
			}
		}

		length, err := parseImperial(seg.Length)
		if err != nil {
			continue
		}
		if length <= 0 {
			continue
		}

		rad := angle * math.Pi / 180.0
		last := points[len(points)-1]
		dx := length * math.Cos(rad)
		dy := length * math.Sin(rad)
		points = append(points, Point{
			X: last.X + dx,
			Y: last.Y + dy,
		})
	}

	if len(points) < 3 {
		return PerimeterResult{Points: points, Closed: false}
	}

	first := points[0]
	last := points[len(points)-1]
	dist := math.Sqrt((last.X-first.X)*(last.X-first.X) + (last.Y-first.Y)*(last.Y-first.Y))
	closed := dist < 0.5

	return PerimeterResult{
		Points: points,
		Closed: closed,
	}
}

func (a *App) SaveSegments(projectID int, segments []Segment) error {
	return a.db.SaveState(fmt.Sprintf("segments_%d", projectID), segments)
}

func (a *App) LoadSegments(projectID int) []Segment {
	var segments []Segment
	if err := a.db.LoadState(fmt.Sprintf("segments_%d", projectID), &segments); err != nil {
		return nil
	}
	return segments
}

type JoistGroup struct {
	Direction  string `json:"direction"`
	Count      int    `json:"count"`
	Spacing    string `json:"spacing"`
	PerpOffset string `json:"perpOffset"`
	ParaOffset string `json:"paraOffset"`
	Length     string `json:"length"`
	Thickness  string `json:"thickness"`
}

func (a *App) SaveJoists(projectID int, groups []JoistGroup) error {
	return a.db.SaveState(fmt.Sprintf("joists_%d", projectID), groups)
}

func (a *App) LoadJoists(projectID int) []JoistGroup {
	var groups []JoistGroup
	if err := a.db.LoadState(fmt.Sprintf("joists_%d", projectID), &groups); err != nil {
		return nil
	}
	return groups
}

func (a *App) GetProject(id int) *Project {
	var p Project
	err := a.db.conn.QueryRow(`SELECT id, name FROM projects WHERE id = ?`, id).Scan(&p.ID, &p.Name)
	if err != nil {
		return nil
	}
	return &p
}

func (a *App) ListProjects() []Project {
	rows, err := a.db.conn.Query(`SELECT id, name FROM projects ORDER BY id`)
	if err != nil {
		return nil
	}
	defer rows.Close()
	var projects []Project
	for rows.Next() {
		var p Project
		if err := rows.Scan(&p.ID, &p.Name); err != nil {
			continue
		}
		projects = append(projects, p)
	}
	return projects
}

func (a *App) CreateProject(name string) *Project {
	result, err := a.db.conn.Exec(`INSERT INTO projects (name) VALUES (?)`, name)
	if err != nil {
		return nil
	}
	id, err := result.LastInsertId()
	if err != nil {
		return nil
	}
	return &Project{ID: int(id), Name: name}
}

func (a *App) UpdateProjectName(id int, name string) error {
	_, err := a.db.conn.Exec(`UPDATE projects SET name = ? WHERE id = ?`, name, id)
	return err
}

func (a *App) SaveWindowState(state WindowState) error {
	return a.db.SaveState("window", state)
}

func (a *App) SaveWindowGeometry(x, y, width, height int) {
	_ = a.db.SaveState("window", WindowState{X: x, Y: y, Width: width, Height: height})
}

func (a *App) LoadWindowState() *WindowState {
	var state WindowState
	if err := a.db.LoadState("window", &state); err != nil {
		return nil
	}
	return &state
}

type AppPrefs struct {
	ProjectID int    `json:"projectId"`
	ActiveTab string `json:"activeTab"`
}

func (a *App) SavePrefs(prefs AppPrefs) {
	_ = a.db.SaveState("prefs", prefs)
}

func (a *App) LoadPrefs() *AppPrefs {
	var prefs AppPrefs
	if err := a.db.LoadState("prefs", &prefs); err != nil {
		return nil
	}
	return &prefs
}

func (a *App) BackupDatabase() string {
	path, err := a.db.Backup()
	if err != nil {
		return fmt.Sprintf("Error: %s", err.Error())
	}
	return path
}

type FlatnessData struct {
	ParallelStations      []string          `json:"parallelStations"`
	PerpendicularStations []string          `json:"perpendicularStations"`
	Measurements          map[string]string `json:"measurements"`
}

func (a *App) SaveFlatness(projectID int, data FlatnessData) error {
	return a.db.SaveState(fmt.Sprintf("flatness_%d", projectID), data)
}

func (a *App) LoadFlatness(projectID int) *FlatnessData {
	var data FlatnessData
	if err := a.db.LoadState(fmt.Sprintf("flatness_%d", projectID), &data); err != nil {
		return nil
	}
	return &data
}

type VizSettings struct {
	Analysis        string  `json:"analysis"`
	Reference       string  `json:"reference"`
	Interpolation   string  `json:"interpolation"`
	ToleranceInches float64 `json:"toleranceInches"`
	ShowContours    bool    `json:"showContours"`
	HideLabels      bool    `json:"hideLabels"`
	ShowWaypoints   bool    `json:"showWaypoints"`
	DirectionFilter string  `json:"directionFilter"`
}

func (a *App) SaveVizSettings(projectID int, data VizSettings) error {
	return a.db.SaveState(fmt.Sprintf("viz_%d", projectID), data)
}

func (a *App) LoadVizSettings(projectID int) *VizSettings {
	var data VizSettings
	if err := a.db.LoadState(fmt.Sprintf("viz_%d", projectID), &data); err != nil {
		return nil
	}
	return &data
}

type LightFixture struct {
	ID        string  `json:"id"`
	Label     string  `json:"label"`
	Wall      string  `json:"wall"`
	Position  string  `json:"position"`
	Status    string  `json:"status"`
	ColorTemp string  `json:"colorTemp"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
}

func (a *App) SaveLighting(projectID int, lights []LightFixture) error {
	return a.db.SaveState(fmt.Sprintf("lighting_%d", projectID), lights)
}

func (a *App) LoadLighting(projectID int) []LightFixture {
	var lights []LightFixture
	if err := a.db.LoadState(fmt.Sprintf("lighting_%d", projectID), &lights); err != nil {
		return nil
	}
	return lights
}

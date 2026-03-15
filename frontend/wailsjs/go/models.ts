export namespace main {
	
	export class AppPrefs {
	    projectId: number;
	    activeTab: string;
	
	    static createFrom(source: any = {}) {
	        return new AppPrefs(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.projectId = source["projectId"];
	        this.activeTab = source["activeTab"];
	    }
	}
	export class FlatnessData {
	    parallelStations: string[];
	    perpendicularStations: string[];
	    measurements: Record<string, string>;
	
	    static createFrom(source: any = {}) {
	        return new FlatnessData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.parallelStations = source["parallelStations"];
	        this.perpendicularStations = source["perpendicularStations"];
	        this.measurements = source["measurements"];
	    }
	}
	export class JoistGroup {
	    direction: string;
	    count: number;
	    spacing: string;
	    perpOffset: string;
	    paraOffset: string;
	    length: string;
	    thickness: string;
	
	    static createFrom(source: any = {}) {
	        return new JoistGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.direction = source["direction"];
	        this.count = source["count"];
	        this.spacing = source["spacing"];
	        this.perpOffset = source["perpOffset"];
	        this.paraOffset = source["paraOffset"];
	        this.length = source["length"];
	        this.thickness = source["thickness"];
	    }
	}
	export class LightFixture {
	    id: string;
	    label: string;
	    wall: string;
	    position: string;
	    status: string;
	    colorTemp: string;
	    x: number;
	    y: number;
	
	    static createFrom(source: any = {}) {
	        return new LightFixture(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	        this.wall = source["wall"];
	        this.position = source["position"];
	        this.status = source["status"];
	        this.colorTemp = source["colorTemp"];
	        this.x = source["x"];
	        this.y = source["y"];
	    }
	}
	export class Point {
	    x: number;
	    y: number;
	
	    static createFrom(source: any = {}) {
	        return new Point(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	    }
	}
	export class PerimeterResult {
	    points: Point[];
	    closed: boolean;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new PerimeterResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.points = this.convertValues(source["points"], Point);
	        this.closed = source["closed"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Project {
	    id: number;
	    name: string;
	
	    static createFrom(source: any = {}) {
	        return new Project(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	    }
	}
	export class Segment {
	    direction: string;
	    length: string;
	
	    static createFrom(source: any = {}) {
	        return new Segment(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.direction = source["direction"];
	        this.length = source["length"];
	    }
	}
	export class VizSettings {
	    analysis: string;
	    reference: string;
	    interpolation: string;
	    toleranceInches: number;
	    showContours: boolean;
	    hideLabels: boolean;
	    showWaypoints: boolean;
	    directionFilter: string;
	
	    static createFrom(source: any = {}) {
	        return new VizSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.analysis = source["analysis"];
	        this.reference = source["reference"];
	        this.interpolation = source["interpolation"];
	        this.toleranceInches = source["toleranceInches"];
	        this.showContours = source["showContours"];
	        this.hideLabels = source["hideLabels"];
	        this.showWaypoints = source["showWaypoints"];
	        this.directionFilter = source["directionFilter"];
	    }
	}
	export class WindowState {
	    x: number;
	    y: number;
	    width: number;
	    height: number;
	
	    static createFrom(source: any = {}) {
	        return new WindowState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	        this.width = source["width"];
	        this.height = source["height"];
	    }
	}

}


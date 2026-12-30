// Asks macOS which programs have a microphone open right now, and prints the list each time it changes:
//   {"users":[{"pid":123,"path":"/Applications/zoom.us.app/Contents/MacOS/zoom.us"}]}
// It reads no sound at all, only "who has the microphone open". Lango uses it to ask "a call seems to have
// started, turn Lango on?". It needs macOS 14.2 or newer; on an older Mac it prints {"unsupported":true}.
// It ends when the app that started it ends (its input closes).
//
// Build (on a Mac, once):  swiftc -O native/mic-users.swift -o native/mic-users
import CoreAudio
import Darwin
import Foundation

func emit(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object), var line = String(data: data, encoding: .utf8) else { return }
    line += "\n"
    FileHandle.standardOutput.write(line.data(using: .utf8)!)
}

func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
    return AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}

@available(macOS 14.2, *)
func processObjects() -> [AudioObjectID] {
    var addr = address(kAudioHardwarePropertyProcessObjectList)
    var size: UInt32 = 0
    let system = AudioObjectID(kAudioObjectSystemObject)
    guard AudioObjectGetPropertyDataSize(system, &addr, 0, nil, &size) == noErr, size > 0 else { return [] }
    let count = Int(size) / MemoryLayout<AudioObjectID>.size
    var ids = [AudioObjectID](repeating: 0, count: count)
    guard AudioObjectGetPropertyData(system, &addr, 0, nil, &size, &ids) == noErr else { return [] }
    return Array(ids.prefix(Int(size) / MemoryLayout<AudioObjectID>.size))
}

@available(macOS 14.2, *)
func usesMicrophone(_ id: AudioObjectID) -> Bool {
    var addr = address(kAudioProcessPropertyIsRunningInput)
    var value: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    return AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &value) == noErr && value != 0
}

@available(macOS 14.2, *)
func pid(of id: AudioObjectID) -> pid_t? {
    var addr = address(kAudioProcessPropertyPID)
    var value: pid_t = 0
    var size = UInt32(MemoryLayout<pid_t>.size)
    return AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &value) == noErr && value > 0 ? value : nil
}

func path(of pid: pid_t) -> String {
    var buffer = [CChar](repeating: 0, count: 4096)
    let length = proc_pidpath(pid, &buffer, UInt32(buffer.count))
    return length > 0 ? String(cString: buffer) : ""
}

// The parent closed: stop.
Thread.detachNewThread {
    while FileHandle.standardInput.availableData.count > 0 {}
    exit(0)
}

if #available(macOS 14.2, *) {
    var last: String? = nil
    while true {
        var users: [[String: Any]] = []
        for id in processObjects() where usesMicrophone(id) {
            guard let p = pid(of: id) else { continue }
            let file = path(of: p)
            if !file.isEmpty { users.append(["pid": Int(p), "path": file]) }
        }
        users.sort { ($0["path"] as! String) < ($1["path"] as! String) }
        let key = users.map { "\($0["pid"]!):\($0["path"]!)" }.joined(separator: "|")
        if key != last { last = key; emit(["users": users]) }
        Thread.sleep(forTimeInterval: 2)
    }
} else {
    emit(["unsupported": true])
    while true { Thread.sleep(forTimeInterval: 3600) }
}

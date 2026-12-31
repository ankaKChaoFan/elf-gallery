"""Record each ribbon's pivot before joining blades by material in Blender."""


def bind(ob, segments):
    mesh = ob.data
    mesh.attributes.new(name="_PIVOT", type="FLOAT_VECTOR", domain="POINT")
    mesh.attributes.new(name="_TRAVEL", type="FLOAT", domain="POINT")
    stride = 2 * (segments + 1)
    assert len(mesh.vertices) % stride == 0
    for start in range(0, len(mesh.vertices), stride):
        p = (mesh.vertices[start].co + mesh.vertices[start + 1].co) * 0.5
        for i in range(stride):
            # Custom glTF attributes are copied verbatim, convert to Y-up.
            mesh.attributes["_PIVOT"].data[start + i].vector = (p.x, p.z, -p.y)
            mesh.attributes["_TRAVEL"].data[start + i].value = (i // 2) / segments

import ast
from pathlib import Path
import unittest

# Load just the validation functions: the FreeCAD script calls main on import.
source = Path(__file__).resolve().parents[1] / 'tools' / 'judge-freecad.py'
tree = ast.parse(source.read_text())
functions = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in ('require', 'validate_intersection_records')]
namespace = {}
exec(compile(ast.Module(body=functions, type_ignores=[]), str(source), 'exec'), namespace)
validate = namespace['validate_intersection_records']


class IntersectionRecordsTest(unittest.TestCase):
    def test_exactly_four_tuple_elements(self):
        validate(None)
        validate([(0, 1, object(), object())])
        for record in [(0, 1, object()), (0, 1, object(), object(), 'extra'), [0, 1, object(), object()]]:
            with self.subTest(record=record), self.assertRaisesRegex(ValueError, 'invalid FreeCAD intersection record'):
                validate([record])


if __name__ == '__main__':
    unittest.main()

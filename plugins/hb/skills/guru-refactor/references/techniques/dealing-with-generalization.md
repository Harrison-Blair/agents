# Dealing with Generalization

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/techniques/dealing-with-generalization> and the page of each technique. This file copies no text. Each entry gives the link to its source page.

The techniques in this group are about abstraction. Most of them move functions along the inheritance hierarchy of classes, or create new classes and interfaces. Some replace inheritance with delegation, or delegation with inheritance.

Each **Fixes smells** item names a smell in [../smells.md](../smells.md).

## Contents

- [Pull Up Field](#pull-up-field)
- [Pull Up Method](#pull-up-method)
- [Pull Up Constructor Body](#pull-up-constructor-body)
- [Push Down Field](#push-down-field)
- [Push Down Method](#push-down-method)
- [Extract Subclass](#extract-subclass)
- [Extract Superclass](#extract-superclass)
- [Extract Interface](#extract-interface)
- [Collapse Hierarchy](#collapse-hierarchy)
- [Form Template Method](#form-template-method)
- [Replace Inheritance with Delegation](#replace-inheritance-with-delegation)
- [Replace Delegation with Inheritance](#replace-delegation-with-inheritance)

## Pull Up Field

- **Problem**: Two subclasses each have an identical field.
- **Solution**: Move the field from the subclasses to the superclass.
- **Why**:
  - The subclasses grew and developed separately. As a result, they have identical or almost identical fields and methods.
- **Steps**:
  1. Make sure that the subclasses use the fields for the same purpose.
  2. Fields with different names must get one name. Change all references to the fields in the existing code.
  3. Create a field with that name in the superclass. If the fields were private, make the superclass field protected.
  4. Remove the fields from the subclasses.
  5. Possibly use [Self Encapsulate Field](organizing-data.md#self-encapsulate-field) on the new field to hide it behind access methods.
- **Example**:

  Before:

  ```text
  class Vehicle
  class Truck extends Vehicle
      field plateNumber
  class Van extends Vehicle
      field plateNumber
  ```

  After:

  ```text
  class Vehicle
      field plateNumber
  class Truck extends Vehicle
  class Van extends Vehicle
  ```

- **Benefits**:
  - The subclasses have no duplicate fields.
  - Later, it is easier to move duplicate methods, if there are any, from the subclasses to the superclass.
- **Related**:
  - Opposite: [Push Down Field](#push-down-field)
  - Similar: [Pull Up Method](#pull-up-method)
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/pull-up-field>

## Pull Up Method

- **Problem**: Subclasses have methods that do similar work.
- **Solution**: Make the methods identical. Then move them to the related superclass.
- **Why**:
  - The subclasses grew and developed independently. As a result, they have identical or almost identical fields and methods.
- **Steps**:
  1. Examine the similar methods. If they are not identical, format them so that they match.
  2. If the methods use different sets of parameters, give the parameters the form that you want for the superclass version.
  3. Put a copy of the method in the superclass. The code of the method can use fields and methods that only the subclasses have. These are not available in the superclass. To solve this problem:
     - For fields, use [Pull Up Field](#pull-up-field). Or use [Self Encapsulate Field](organizing-data.md#self-encapsulate-field) to create getters and setters in the subclasses, and declare these getters as abstract in the superclass.
     - For methods, use [Pull Up Method](#pull-up-method). Or add abstract declarations of them to the superclass. Then the superclass becomes abstract, if it was not abstract before.
  4. Remove the methods from the subclasses.
  5. Examine the places that call the method. At some of these places, you can possibly use the superclass in place of a subclass.
- **Example**:

  Before:

  ```text
  class Document
  class Invoice extends Document
      function printHeader()
  class Letter extends Document
      function printHeader()
  ```

  After:

  ```text
  class Document
      function printHeader()
  class Invoice extends Document
  class Letter extends Document
  ```

- **Benefits**:
  - It removes duplicate code. If a method must change, it is better to change it at one place. The other way is to find all its duplicates in the subclasses.
  - You can also use the technique when a subclass overrides a superclass method, for some reason, but does essentially the same work.
- **Related**:
  - Opposite: [Push Down Method](#push-down-method)
  - Similar: [Pull Up Field](#pull-up-field)
  - Helps: [Form Template Method](#form-template-method)
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/pull-up-method>

## Pull Up Constructor Body

- **Problem**: The constructors of subclasses contain mostly identical code.
- **Solution**: Add a constructor to the superclass. Put the code that the subclasses share in it. Each subclass constructor then calls the superclass constructor.
- **Why**: The technique differs from [Pull Up Method](#pull-up-method) in these ways:
  - In Java, subclasses cannot inherit a constructor. Thus you cannot simply apply Pull Up Method to the constructor of a subclass and remove that constructor after its code moves to the superclass. You create a constructor in the superclass. You also need subclass constructors that only delegate to the superclass constructor.
  - In C++, the superclass constructor runs automatically before the subclass constructor. The same is true in Java when you do not call the superclass constructor explicitly. Thus you must move the shared code only from the start of the subclass constructors. You cannot call the superclass constructor from any position in a subclass constructor.
  - Most programming languages let a subclass constructor take parameters that differ from those of the superclass constructor. Thus give the superclass constructor only the parameters that it really needs.
- **Steps**:
  1. Create a constructor in the superclass.
  2. Try to move as much shared code as possible to the start of each subclass constructor. Then move the shared code from the start of each subclass constructor to the superclass constructor.
  3. Put the call to the superclass constructor on the first line of the subclass constructors.
- **Example**:

  Before:

  ```text
  class Kiosk extends Terminal
      constructor(location, serial, screenSize)
          this.location = location
          this.serial = serial
          this.screenSize = screenSize
  ```

  After:

  ```text
  class Terminal
      constructor(location, serial)
          this.location = location
          this.serial = serial

  class Kiosk extends Terminal
      constructor(location, serial, screenSize)
          super(location, serial)
          this.screenSize = screenSize
  ```

- **Related**:
  - Similar: [Pull Up Method](#pull-up-method)
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/pull-up-constructor-body>

## Push Down Field

- **Problem**: Only a few subclasses use a field.
- **Solution**: Move the field to these subclasses.
- **Why**:
  - The plan was to use the field in all classes. But in reality, only some subclasses use it. For example, this can occur when planned features do not become real.
  - This can also occur when you extract or remove a part of the functions of a class hierarchy.
- **Steps**:
  1. Declare the field in all the subclasses that need it.
  2. Remove the field from the superclass.
- **Example**:

  Before:

  ```text
  class Account
      field overdraftLimit
  class CurrentAccount extends Account
  class SavingsAccount extends Account
  ```

  After:

  ```text
  class Account
  class CurrentAccount extends Account
      field overdraftLimit
  class SavingsAccount extends Account
  ```

- **Benefits**:
  - The internal coherence of the class becomes better. The field is where the code really uses it.
  - When you move the field to several subclasses at the same time, these fields can develop independently. This creates duplicate code. Thus use the technique only when you really plan different uses for the fields.
- **Related**:
  - Opposite: [Pull Up Field](#pull-up-field)
  - Similar: [Push Down Method](#push-down-method)
  - Helps: [Extract Subclass](#extract-subclass)
- **Fixes smells**: [Refused Bequest](../smells.md#refused-bequest)
- **Source**: <https://refactoring.guru/push-down-field>

## Push Down Method

- **Problem**: A superclass implements a behavior, but only one subclass or a few subclasses use it.
- **Solution**: Move this behavior to the subclasses.
- **Why**:
  - At first, the plan was one method for all classes. In reality, only one subclass uses it. This can occur when planned features do not become real.
  - This can also occur after a partial extraction or removal of functions from a class hierarchy. Then only one subclass uses the method that remains.
  - If more than one subclass needs a method, but not all of them, an intermediate subclass can be useful. Move the method to it. This prevents the duplicate code that a move of the method to all subclasses would cause.
- **Steps**:
  1. Add the method to a subclass, with a copy of the superclass code.
  2. The superclass must no longer contain the method.
  3. Find each place that uses the method. Check that they call it from the necessary subclass.
- **Example**:

  Before:

  ```text
  class Shape
      function cornerCount()
  class Polygon extends Shape
  class Circle extends Shape
  ```

  After:

  ```text
  class Shape
  class Polygon extends Shape
      function cornerCount()
  class Circle extends Shape
  ```

- **Benefits**:
  - The coherence of the class becomes better. The method is where you expect it.
- **Related**:
  - Opposite: [Pull Up Method](#pull-up-method)
  - Similar: [Push Down Field](#push-down-field)
  - Helps: [Extract Subclass](#extract-subclass)
- **Fixes smells**: [Refused Bequest](../smells.md#refused-bequest)
- **Source**: <https://refactoring.guru/push-down-method>

## Extract Subclass

- **Problem**: A class has features that the code uses only in some cases.
- **Solution**: Create a subclass. Use it in these cases.
- **Why**:
  - The main class has methods and fields for one rare use case. The case is rare, but the class is responsible for it.
  - A move of all the related fields and methods to a fully separate class would be wrong. But you can move them to a subclass. This technique does that.
- **Steps**:
  1. Create a new subclass of the class in question.
  2. If objects of the subclass need more data at creation, give the subclass a constructor with the necessary parameters. Remember to call the parent implementation of the constructor.
  3. Find each place that calls the parent constructor. Where the code needs the functions of the subclass, use the subclass constructor in place of the parent constructor.
  4. Use [Push Down Method](#push-down-method) and [Push Down Field](#push-down-field) to give the subclass the necessary methods and fields of the parent. Move the methods first, because that is simpler. Then the fields stay accessible during the full process. Before the move, the parent class has them. After the move, the subclass has them.
  5. After the subclass is complete, find each old field that selected the functions. Remove these fields. To do this, use polymorphism in place of all the operators that used the fields. For example, the method `monthlyFee()` of `Account` uses the field `isBusiness` to select a calculation. After the refactoring, the field is gone, and `Account` and `BusinessAccount` each implement `monthlyFee()`.
- **Example**:

  Before:

  ```text
  class Booking
      field date
      field groupSize
      field groupDiscount
      function price()
      function groupInvoice()
  ```

  After:

  ```text
  class Booking
      field date
      function price()
  class GroupBooking extends Booking
      field groupSize
      field groupDiscount
      function groupInvoice()
  ```

- **Benefits**:
  - You can create a subclass quickly and easily.
  - If the main class now implements more than one such special case, you can create several separate subclasses.
- **Drawbacks**:
  - Inheritance seems simple, but it can lead to a dead end when you must separate several class hierarchies. For example, the behavior of a class `Lamp` depends on its power source and its color. You make the hierarchies `Battery`/`Mains` and `Warm`/`Cool`.
  - Problems start when you need a lamp that is both `Battery` and `Warm`, because an object can come from only one class.
  - Composition in place of inheritance prevents this problem (see the [Strategy](../../../guru-patterns/references/strategy.md) pattern). `Lamp` then has two component fields, power source and color, with component objects of the necessary classes. Thus a `Lamp` can have `BatteryPower` and `WarmColor`.
- **Related**:
  - Similar: [Extract Class](moving-features-between-objects.md#extract-class)
- **Fixes smells**: [Large Class](../smells.md#large-class)
- **Source**: <https://refactoring.guru/extract-subclass>

## Extract Superclass

- **Problem**: Two classes contain some of the same fields and methods.
- **Solution**: Give both classes one new superclass. Put every identical field and method there.
- **Why**:
  - One type of duplicate code occurs when two classes do similar tasks in the same way, or in different ways. Objects have inheritance, a built-in mechanism that makes such cases simpler.
  - But often nobody sees this similarity until the classes exist. Then the inheritance structure must come later.
  - You cannot use this technique on classes that already have a superclass.
- **Steps**:
  1. Create an abstract superclass.
  2. Use [Pull Up Field](#pull-up-field), [Pull Up Method](#pull-up-method), and [Pull Up Constructor Body](#pull-up-constructor-body) to move the shared functions to the superclass. Start with the fields. In addition to the shared fields, you must move the fields that the shared methods use.
  3. Find places in the client where the new class can replace subclasses, for example in type declarations.
- **Example**:

  Before:

  ```text
  class Truck
      field fuelLevel
      function refuel(amount)
      function loadCargo()
  class Bus
      field fuelLevel
      function refuel(amount)
      function boardPassengers()
  ```

  After:

  ```text
  abstract class Vehicle
      field fuelLevel
      function refuel(amount)
  class Truck extends Vehicle
      function loadCargo()
  class Bus extends Vehicle
      function boardPassengers()
  ```

- **Benefits**:
  - The code has no duplicates. Shared fields and methods are in one place only.
- **Related**:
  - Similar: [Extract Interface](#extract-interface)
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/extract-superclass>

## Extract Interface

- **Problem**: Many clients use the same part of the interface of a class. Or two classes have a part of their interfaces in common.
- **Solution**: Move this identical part to its own interface.
- **Why**:
  - Interfaces are very suitable when classes have special responsibilities in different situations. Use this technique to show each responsibility explicitly.
  - Interfaces are also convenient when you must describe what operations a class does on its server. If the plan is to permit servers of many types later, all servers must implement the interface.
  - [Extract Superclass](#extract-superclass) and this technique are somewhat similar. An extracted interface isolates only shared interfaces, not shared code. Thus, if classes contain [Duplicate Code](../smells.md#duplicate-code), an extracted interface does not remove it.
  - [Extract Class](moving-features-between-objects.md#extract-class) can make this problem smaller. Use it to move the behavior that contains the duplicate code to a separate component, and delegate all the work to that component.
  - If the shared behavior is large, you can always use Extract Superclass. This is easier, but then you get only one parent class.
- **Steps**:
  1. Create an empty interface.
  2. Declare the shared operations in the interface.
  3. Declare that the necessary classes implement the interface.
  4. Change the type declarations in the client so that they use the new interface.
- **Example**:

  Before:

  ```text
  class Printer
      function print(doc)
      function status()
      function powerOff()
  class Scanner
      function scan()
      function status()
      function powerOff()
  ```

  After:

  ```text
  interface Device
      function status()
      function powerOff()
  class Printer implements Device
      function print(doc)
      function status()
      function powerOff()
  class Scanner implements Device
      function scan()
      function status()
      function powerOff()
  ```

- **Related**:
  - Similar: [Extract Superclass](#extract-superclass)
- **Source**: <https://refactoring.guru/extract-interface>

## Collapse Hierarchy

- **Problem**: In a class hierarchy, a subclass is almost the same as its superclass.
- **Solution**: Make one class from the subclass and the superclass.
- **Why**:
  - The program grew over time, and a subclass and its superclass became almost the same. For example, someone removed a feature from the subclass and moved a method to the superclass. Now the two classes are very similar.
  - The technique is a variant of [Inline Class](moving-features-between-objects.md#inline-class) in which the code moves to the superclass or to the subclass.
  - If the hierarchy has more than one subclass, the remaining subclasses should inherit from the merged class after the refactoring.
  - But this can violate the Liskov substitution principle. For example, a program has the superclass `Animal` and the subclasses `Dog` and `Fish`. If you collapse `Animal` into `Dog` by mistake, `Fish` can become a subclass of `Dog`.
- **Steps**:
  1. Of the superclass and the subclass, select the class that is simpler to remove.
  2. If you remove the subclass, use [Pull Up Field](#pull-up-field) and [Pull Up Method](#pull-up-method). If you remove the superclass, use [Push Down Field](#push-down-field) and [Push Down Method](#push-down-method).
  3. Replace all uses of the class that you remove with the class that receives the fields and methods. Often these uses are code that creates classes, the types of variables and parameters, and documentation in code comments.
  4. Remove the empty class.
- **Example**:

  Before:

  ```text
  class Message
      field body
      function send()
  class TextMessage extends Message
      function length()
  ```

  After:

  ```text
  class Message
      field body
      function send()
      function length()
  ```

- **Benefits**:
  - The program is less complex. With fewer classes, there are fewer things to remember. There are also fewer moving parts that a future change can break.
  - When one class defines the methods, it is easier to move through the code. You do not need to search the full hierarchy for a specific method.
- **Related**:
  - Similar: [Inline Class](moving-features-between-objects.md#inline-class)
- **Fixes smells**: [Lazy Class](../smells.md#lazy-class), [Speculative Generality](../smells.md#speculative-generality)
- **Source**: <https://refactoring.guru/collapse-hierarchy>

## Form Template Method

- **Problem**: The algorithms in some subclasses have similar steps, and the steps come in the same sequence.
- **Solution**: Move the structure of the algorithm and the identical steps to a superclass. Keep the implementations of the different steps in the subclasses. This technique implements the [Template Method](../../../guru-patterns/references/template-method.md) pattern.
- **Why**:
  - Programmers develop the subclasses in parallel, sometimes different programmers. This causes duplicate code, errors, and difficult maintenance, because each change must occur in all the subclasses.
- **Steps**:
  1. Divide the algorithms in the subclasses into their parts, and put each part in a separate method. [Extract Method](composing-methods.md#extract-method) can help.
  2. Move the resulting methods that are identical in all subclasses to the superclass with [Pull Up Method](#pull-up-method).
  3. Give consistent names to the methods that are not similar with [Rename Method](simplifying-method-calls.md#rename-method).
  4. Use [Pull Up Method](#pull-up-method) to move the signatures of the methods that are not similar to the superclass, as abstract methods. Keep their implementations in the subclasses.
  5. Last, move the main algorithm method to the superclass. It must now work with the steps that the superclass describes, both real and abstract.
- **Example**:

  Before:

  ```text
  class Export
  class CsvExport extends Export
      function run()
          open()
          writeRows(asCsv())
          close()
  class JsonExport extends Export
      function run()
          open()
          writeRows(asJson())
          close()
  ```

  After:

  ```text
  abstract class Export
      function run()
          open()
          writeRows(format())
          close()
      abstract function format()
  class CsvExport extends Export
      function format(): return asCsv()
  class JsonExport extends Export
      function format(): return asJson()
  ```

- **Benefits**:
  - Duplicate code is not always a simple copy and paste. Often the duplication is at a higher level. An example is two methods that send a report, one by email and one by fax, when only the delivery step differs.
  - A template method removes this duplication. It merges the shared steps of the algorithm in a superclass and keeps only the differences in the subclasses.
  - A template method applies the Open/Closed Principle. For a new version of the algorithm, you only create a new subclass. You do not change the existing code.
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/form-template-method>

## Replace Inheritance with Delegation

- **Problem**: A subclass uses only a part of the methods of its superclass. Or the subclass cannot inherit the data of the superclass.
- **Solution**: Create a field and put an object of the superclass in it. Delegate methods to that object, and remove the inheritance.
- **Why**:
  - Composition in place of inheritance can make the class design much better in these cases:
    - The subclass violates the Liskov substitution principle. Thus the inheritance exists only to combine shared code, not because the subclass extends the superclass.
    - The subclass uses only a part of the methods of the superclass. Then eventually someone will call a superclass method that they must not call.
  - The technique separates the two classes. The superclass becomes a helper of the subclass, not its parent.
  - The subclass does not inherit all superclass methods. It has only the methods that it needs, and these methods delegate to the methods of the superclass object.
- **Steps**:
  1. Add a field to the subclass that holds the superclass. At first, the field holds the current object.
  2. In the subclass methods, use the superclass object where they used `this`.
  3. The client calls some inherited methods. For each of them, add a simple delegating method to the subclass.
  4. Remove the declaration that the subclass inherits from the superclass.
  5. Change the initialization of the field that holds the former superclass, so that it creates a new object.
- **Example**:

  Before:

  ```text
  class AuditLog extends File
      function record(event)
          this.append(event.text)
      // also inherits delete(), rename(), and truncate()
  ```

  After:

  ```text
  class AuditLog
      field file = new File()
      function record(event)
          file.append(event.text)
      function size()
          return file.size()
  ```

- **Benefits**:
  - The class does not contain unnecessary methods that it inherited from the superclass.
  - The delegate field can hold different objects with different implementations. In effect, you get the [Strategy](../../../guru-patterns/references/strategy.md) design pattern.
- **Drawbacks**:
  - You must write many simple delegating methods.
- **Related**:
  - Opposite: [Replace Delegation with Inheritance](#replace-delegation-with-inheritance)
- **Source**: <https://refactoring.guru/replace-inheritance-with-delegation>

## Replace Delegation with Inheritance

- **Problem**: A class has many simple delegating methods, which call all the methods of one other class.
- **Solution**: Make the class inherit from the delegate class. Then the delegating methods are not necessary.
- **Why**:
  - Delegation is more flexible than inheritance. You can change how the delegation works, and you can put other classes there too.
  - But delegation stops being useful when you delegate to only one class and to all of its public methods.
  - In that case, inheritance in place of delegation removes many delegating methods from the class. Also, you do not need to create a delegating method for each new method of the delegate class.
  - Do not use the technique if the class delegates to only some public methods of the delegate. That would violate the Liskov substitution principle.
  - You can use the technique only if the class does not have a parent yet.
- **Steps**:
  1. Make the delegate class the parent of the class.
  2. Put the current object in the field that holds the reference to the delegate object.
  3. Remove the simple delegating methods one at a time. If their names were different, use [Rename Method](simplifying-method-calls.md#rename-method) to give all the methods one name.
  4. Make each reference to the delegate field refer to the current object.
  5. Then remove the delegate field.
- **Example**:

  Before:

  ```text
  class Team
      field members = new Roster()
      function add(person): members.add(person)
      function remove(person): members.remove(person)
      function count(): return members.count()
  ```

  After:

  ```text
  class Team extends Roster
      // add(), remove(), and count() come from Roster
  ```

- **Benefits**:
  - The code is shorter. The delegating methods are no longer necessary.
- **Related**:
  - Opposite: [Replace Inheritance with Delegation](#replace-inheritance-with-delegation)
  - Similar: [Remove Middle Man](moving-features-between-objects.md#remove-middle-man)
- **Fixes smells**: [Inappropriate Intimacy](../smells.md#inappropriate-intimacy)
- **Source**: <https://refactoring.guru/replace-delegation-with-inheritance>
